/** 后台只检查版本，下载和安装均由用户主动触发。 */
import path from 'path'
import { app, dialog, net, shell, BrowserWindow } from 'electron'
// electron-updater 是 CJS 包，autoUpdater 以 getter 导出，ESM 下无法具名导入
import electronUpdater, { type AppUpdater, type UpdateInfo } from 'electron-updater'
import type { ClientUpdateStatus } from '@autorecord/shared'
import { logger } from './logger'
import { paths } from './env'
import { getSettings } from './settings'
import { readJSONFileSync, writeJSONFileSync } from './utils'
import packageJSON from '../package.json'

const AUTO_CHECK_DELAY = 10_000
const AUTO_CHECK_INTERVAL = 24 * 60 * 60 * 1000
const REQUEST_TIMEOUT = 15_000

const updaterStatePath = path.join(paths.config, 'updater.json')

interface UpdaterState {
  /** 已下载完成、等待安装的版本（仅 Windows） */
  downloadedVersion?: string
}

interface LatestRelease {
  version: string
  url: string
}

const messages = {
  zh: {
    title: '检查更新',
    openDownloadPage: '前往下载',
    downloaded: (v: string) => `新版本 v${v} 已下载完成`,
    downloadedDetail: '安装时会关闭应用，正在进行的录制会中断，安装完成后自动重新打开。',
    installNow: '立即安装',
    later: '稍后',
    latest: (current: string) => `当前已是最新版本 v${current}`,
    failed: '检查更新失败，请检查网络后重试',
    downloadFailed: '下载更新失败，可以前往下载页手动下载安装',
    ok: '确定',
  },
  en: {
    title: 'Check for Updates',
    openDownloadPage: 'Open Download Page',
    downloaded: (v: string) => `New version v${v} has been downloaded`,
    downloadedDetail:
      'Installing will close the app and interrupt ongoing recordings. The app will reopen after installation.',
    installNow: 'Install Now',
    later: 'Later',
    latest: (current: string) => `You are using the latest version v${current}`,
    failed: 'Failed to check for updates, please check your network and try again',
    downloadFailed: 'Failed to download the update. You can download it manually from the download page',
    ok: 'OK',
  },
  ru: {
    title: 'Проверка обновлений',
    openDownloadPage: 'Открыть страницу загрузки',
    downloaded: (v: string) => `Новая версия v${v} загружена`,
    downloadedDetail:
      'Установка закроет приложение и прервёт текущие записи. После установки приложение откроется снова.',
    installNow: 'Установить сейчас',
    later: 'Позже',
    latest: (current: string) => `Установлена последняя версия v${current}`,
    failed: 'Не удалось проверить обновления, проверьте сеть и повторите попытку',
    downloadFailed: 'Не удалось загрузить обновление. Скачайте его вручную со страницы загрузки',
    ok: 'OK',
  },
}

function getMessages() {
  const locale = getSettings().locale ?? app.getLocale()
  if (locale.startsWith('zh')) return messages.zh
  if (locale.startsWith('ru')) return messages.ru
  return messages.en
}

function parseVersion(version: string): number[] | null {
  const match = version.trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/)
  return match ? match.slice(1).map(Number) : null
}

function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i]
  }
  return false
}

function getRepoURL(): string {
  return packageJSON.repository.replace(/\.git$|\/$/g, '')
}

function getReleasePageURL(version: string): string {
  return `${getRepoURL()}/releases/tag/v${version}`
}

function readState(): UpdaterState {
  return readJSONFileSync<UpdaterState>(updaterStatePath, {})
}

function updateState(patch: Partial<UpdaterState>): void {
  writeJSONFileSync<UpdaterState>(updaterStatePath, { ...readState(), ...patch })
}

let updateStatus: ClientUpdateStatus | undefined

export function getUpdateStatus(): ClientUpdateStatus {
  if (updateStatus) return updateStatus
  const { downloadedVersion } = readState()
  if (isAutoUpdateSupported() && downloadedVersion && isNewerVersion(downloadedVersion, app.getVersion())) {
    return { state: 'downloaded', version: downloadedVersion }
  }
  return { state: 'idle' }
}

function setUpdateStatus(status: ClientUpdateStatus): void {
  updateStatus = status
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('update-status-change', status)
    }
  }
}

function getDialogWindow(): BrowserWindow | undefined {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
}

async function showMessageBox(opts: Electron.MessageBoxOptions) {
  const window = getDialogWindow()
  return window ? dialog.showMessageBox(window, opts) : dialog.showMessageBox(opts)
}

/** 只有打包后的 Windows 客户端走自动更新 */
function isAutoUpdateSupported(): boolean {
  return process.platform === 'win32' && app.isPackaged
}

let updater: AppUpdater | null = null

function getUpdater(): AppUpdater {
  if (updater) return updater
  updater = electronUpdater.autoUpdater
  // 下载和安装的时机都由这里控制
  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
  updater.logger = logger
  return updater
}

/** 有新版本时返回更新信息 */
async function checkWithUpdater(): Promise<UpdateInfo | null> {
  const result = await getUpdater().checkForUpdates()
  if (!result?.isUpdateAvailable) {
    setUpdateStatus({ state: 'idle' })
    return null
  }

  const { version } = result.updateInfo
  const state = readState().downloadedVersion === version ? 'downloaded' : 'available'
  setUpdateStatus({ state, version })
  return result.updateInfo
}

function setTaskbarProgress(progress: number) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.setProgressBar(progress)
  }
}

/** 下载 checkWithUpdater 检查到的版本，已下载过时会校验并直接使用缓存 */
async function downloadUpdate(version: string): Promise<void> {
  const instance = getUpdater()
  let lastPercent: number | null = null
  const onProgress = (info: { percent: number }) => {
    if (!Number.isFinite(info.percent)) return
    const percent = Math.min(100, Math.max(0, Math.floor(info.percent)))
    if (percent === lastPercent) return
    lastPercent = percent
    setUpdateStatus({ state: 'downloading', version, percent })
    setTaskbarProgress(percent / 100)
  }
  const currentStatus = getUpdateStatus()
  if (currentStatus.state !== 'downloaded' || currentStatus.version !== version) {
    setUpdateStatus({ state: 'downloading', version, percent: null })
  }
  instance.on('download-progress', onProgress)
  try {
    await instance.downloadUpdate()
    readyVersion = version
    updateState({ downloadedVersion: version })
    setUpdateStatus({ state: 'downloaded', version })
  } catch (error) {
    updateState({ downloadedVersion: undefined })
    setUpdateStatus({ state: 'available', version })
    throw error
  } finally {
    instance.off('download-progress', onProgress)
    setTaskbarProgress(-1)
  }
}

function installUpdate(): void {
  // 静默安装（沿用之前的安装目录），安装完成后自动重新打开应用
  getUpdater().quitAndInstall(true, true)
}

async function fetchLatestRelease(): Promise<LatestRelease> {
  const repo = new URL(getRepoURL()).pathname.replace(/^\//, '')
  // 用 net.fetch 而不是 node 的 fetch，这样会走系统代理
  const res = await net.fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': `${packageJSON.name}/${app.getVersion()}`,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  })
  if (!res.ok) throw new Error(`GitHub API responded ${res.status}`)

  const data = (await res.json()) as { tag_name?: unknown; html_url?: unknown }
  if (typeof data.tag_name !== 'string' || typeof data.html_url !== 'string' || !parseVersion(data.tag_name)) {
    throw new Error('Invalid release data')
  }
  return { version: data.tag_name.replace(/^v/, ''), url: data.html_url }
}

let busy = false
let readyVersion: string | undefined

export async function checkForUpdates(manual = false): Promise<void> {
  if (busy) return
  busy = true
  const t = getMessages()
  try {
    if (isAutoUpdateSupported()) {
      if (await checkWithUpdater()) return
    } else {
      const release = await fetchLatestRelease()
      if (isNewerVersion(release.version, app.getVersion())) {
        setUpdateStatus({ state: 'available', version: release.version, externalUrl: release.url })
        return
      }
      setUpdateStatus({ state: 'idle' })
    }
    if (manual)
      await showMessageBox({ type: 'info', title: t.title, message: t.latest(app.getVersion()), buttons: [t.ok] })
  } catch (error) {
    logger.warn('check for updates failed', error)
    if (manual) await showMessageBox({ type: 'error', title: t.title, message: t.failed, buttons: [t.ok] })
  } finally {
    busy = false
  }
}

export async function startUpdateDownload(): Promise<void> {
  const status = getUpdateStatus()
  if (busy || status.state !== 'available') return
  if (status.externalUrl) return shell.openExternal(status.externalUrl)
  busy = true
  const t = getMessages()
  try {
    await downloadUpdate(status.version)
  } catch (error) {
    logger.warn('download update failed', error)
    const { response } = await showMessageBox({
      type: 'error',
      title: t.title,
      message: t.downloadFailed,
      buttons: [t.openDownloadPage, t.ok],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    })
    if (response === 0) await shell.openExternal(getReleasePageURL(status.version))
  } finally {
    busy = false
  }
}

export async function confirmUpdateInstall(): Promise<void> {
  const status = getUpdateStatus()
  if (busy || status.state !== 'downloaded') return
  busy = true
  const t = getMessages()
  try {
    const { response } = await showMessageBox({
      type: 'info',
      title: t.title,
      message: t.downloaded(status.version),
      detail: t.downloadedDetail,
      buttons: [t.installNow, t.later],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    })
    if (response !== 0) return
    // 重启后重新获取更新信息并校验缓存，版本变化时交由用户重新选择。
    if (readyVersion !== status.version) {
      const info = await checkWithUpdater()
      if (info?.version !== status.version) return
      await downloadUpdate(status.version)
    }
    installUpdate()
  } catch (error) {
    logger.warn('prepare installation failed', error)
    await showMessageBox({ type: 'error', title: t.title, message: t.failed, buttons: [t.ok] })
  } finally {
    busy = false
  }
}

/** 启动后延迟检查一次，之后每天检查一次。开发环境下不检查 */
export function initAutoCheckForUpdates(): void {
  if (!app.isPackaged) return

  setTimeout(() => void checkForUpdates(), AUTO_CHECK_DELAY)
  setInterval(() => void checkForUpdates(), AUTO_CHECK_INTERVAL)
}
