/**
 * 这个 Service 负责提供具有状态缓存的 recorders 操作，是对 Store 和 LARService 的封装。
 *
 * TODO: Service 从设计上来说只应该依赖 Service、外部模块、更底层的层级，但这个模块里依赖了
 * store，是不是要考虑把 store 也挪到 service 层？
 */
import type { ClientRecorder } from '@autorecord/http-server'
import { Subscription, tap } from 'rxjs'
import { useStore } from '../../store'
import { singleton } from '../../utils'
import { LARServerService } from '../LARServerService'
import { serverMessagesOpened } from '../LARServerService/server_messages'

let fetched = false
let changedIds: Set<ClientRecorder['id']> | undefined
let syncAgain = false
let retryTimer: number | undefined
let retryDelay = 1000

const syncRecorders = singleton(async () => {
  window.clearTimeout(retryTimer)
  retryTimer = undefined
  const { recorders } = useStore()
  do {
    syncAgain = false
    const changed = new Set<ClientRecorder['id']>()
    changedIds = changed
    try {
      // TODO: 虽然 API 设计了分页，但考虑到要结合实时性的复杂度，目前先全量取。
      const { items } = await LARServerService.getRecorders({ page: 1, pageSize: 9999 })
      // Keep live changes received during the request and preserve reactive references.
      const current = new Map(recorders.map((r) => [r.id, r]))
      const next = new Map(items.map((r) => [r.id, r]))
      for (const id of changed) {
        const recorder = current.get(id)
        if (recorder) next.set(id, recorder)
        else next.delete(id)
      }
      const merged = Array.from(next.values(), (r) => Object.assign(current.get(r.id) ?? {}, r))
      recorders.splice(0, recorders.length, ...merged)
      fetched = true
      retryDelay = 1000
    } catch (error) {
      if (!syncAgain) {
        console.error(error)
        retryTimer = window.setTimeout(() => void syncRecorders(), retryDelay)
        retryDelay = Math.min(retryDelay * 2, 30000)
      }
    } finally {
      changedIds = undefined
    }
  } while (syncAgain)
})

async function getReactiveRecorders() {
  if (!fetched) await syncRecorders()
  return useStore().recorders
}

function addOrUpdateRecorderCache(recorder: ClientRecorder): ClientRecorder {
  const store = useStore()
  changedIds?.add(recorder.id)
  const existedRecorder = store.recorders.find((r) => r.id === recorder.id)
  if (existedRecorder == null) {
    // 不能直接返回传入的 recorder，要给一个 reactive 的版本。
    const len = store.recorders.push(recorder)
    return store.recorders[len - 1]
  } else {
    Object.assign(existedRecorder, recorder)
    return existedRecorder
  }
}

function removeRecorderCache(id: ClientRecorder['id']): void {
  const store = useStore()
  changedIds?.add(id)
  const idx = store.recorders.findIndex((r) => r.id === id)
  if (idx === -1) return
  store.recorders.splice(idx, 1)
}

async function getReactiveRecorder(
  id: ClientRecorder['id'],
  opts: { noCache?: boolean } = {},
): Promise<ClientRecorder | undefined> {
  const store = useStore()

  if (opts.noCache) {
    const recorder = await LARServerService.getRecorder({ id })
    return addOrUpdateRecorderCache(recorder)
  }

  return store.recorders.find((r) => r.id === id)
}

async function addRecorder(...args: Parameters<(typeof LARServerService)['addRecorder']>): Promise<ClientRecorder> {
  const recorder = await LARServerService.addRecorder(...args)
  return addOrUpdateRecorderCache(recorder)
}

async function updateRecorder(
  ...args: Parameters<(typeof LARServerService)['updateRecorder']>
): Promise<ClientRecorder> {
  const recorder = await LARServerService.updateRecorder(...args)
  return addOrUpdateRecorderCache(recorder)
}

async function removeRecorder(id: ClientRecorder['id']): Promise<void> {
  await LARServerService.removeRecorder({ id })
  removeRecorderCache(id)
}

async function startRecord(id: ClientRecorder['id']): Promise<ClientRecorder> {
  const recorder = await LARServerService.startRecord({ id })
  return addOrUpdateRecorderCache(recorder)
}

async function stopRecord(id: ClientRecorder['id']): Promise<ClientRecorder> {
  const recorder = await LARServerService.stopRecord({ id })
  return addOrUpdateRecorderCache(recorder)
}

function startUpdateRecordersOnServerMessage() {
  const sub = LARServerService.getServerMessages()
    .pipe(
      tap((msg) => {
        switch (msg.event) {
          case 'add_recorder':
          case 'update_recorder':
            addOrUpdateRecorderCache(msg.recorder)
            break

          case 'remove_recorder':
            removeRecorderCache(msg.id)
            break
        }
      }),
    )
    .subscribe()

  return () => sub.unsubscribe()
}

function startUpdateStoreOnServerMessage() {
  const sub = new Subscription()
  sub.add(startUpdateRecordersOnServerMessage())
  sub.add(() => window.clearTimeout(retryTimer))
  sub.add(
    serverMessagesOpened.subscribe(() => {
      if (changedIds) syncAgain = true
      else if (fetched || retryTimer != null) void syncRecorders()
    }),
  )
  return () => sub.unsubscribe()
}

export const RecorderService = {
  getReactiveRecorders,
  getReactiveRecorder,
  addRecorder,
  updateRecorder,
  removeRecorder,
  startRecord,
  stopRecord,

  startUpdateStoreOnServerMessage,
}
