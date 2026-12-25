/**
 * 这个文件负责暴露 render 进程提供的接口给 web
 * https://electronjs.org/docs/latest/tutorial/tutorial-preload
 */
import type { ClientAPI, ClientUpdateStatus } from '@autorecord/shared'
import { contextBridge, ipcRenderer } from 'electron'
import packageJSON from '../package.json'

const clientAPI: ClientAPI = {
  getVersion() {
    return packageJSON.version
  },
  selectDirectory(opts) {
    return ipcRenderer.invoke('select-directory', opts)
  },
  openRecordDirectory(recordId) {
    return ipcRenderer.invoke('open-record-directory', recordId)
  },
  checkForUpdates() {
    return ipcRenderer.invoke('check-for-updates')
  },
  startUpdateDownload() {
    return ipcRenderer.invoke('start-update-download')
  },
  confirmUpdateInstall() {
    return ipcRenderer.invoke('confirm-update-install')
  },
  getUpdateStatus() {
    return ipcRenderer.invoke('get-update-status')
  },
  onUpdateStatusChange(listener) {
    const handleStatus = (_event: Electron.IpcRendererEvent, status: ClientUpdateStatus) => listener(status)
    ipcRenderer.on('update-status-change', handleStatus)
    return () => {
      ipcRenderer.off('update-status-change', handleStatus)
    }
  },
}

contextBridge.exposeInMainWorld('clientAPI', clientAPI)
