import { Router } from 'express'
import { addRecorderWithAutoIncrementId, recorderManager } from '../manager'
import { pick } from '../utils'
import { API } from './api_types'
import { asyncRouteHandler, createPagedResultGetter, getNumberFromQuery, recorderToClient } from './utils'

const router = Router()

function hasValidDanmakuSettings(args: API.addRecorder.Args | API.updateRecorder.Args): boolean {
  return [args.disableProvideCommentsWhenRecording, args.autoBurnDanmakuOnRecordStop].every(
    (value) => value === undefined || typeof value === 'boolean',
  )
}

// API 的实际实现，这里负责实现对外暴露的接口，并假设 Args 都已经由上一层解析好了
// TODO: 暂时先一起放这个文件里，后面要拆分放到合适的地方

async function getRecorders(args: API.getRecorders.Args): Promise<API.getRecorders.Resp> {
  const pagedGetter = createPagedResultGetter(async (startIdx, count) => {
    return {
      items: recorderManager.recorders.slice(startIdx, startIdx + count).map((item) => recorderToClient(item)),
      total: recorderManager.recorders.length,
    }
  })
  return pagedGetter(args.page, args.pageSize)
}

function getRecorder(args: API.getRecorder.Args): API.getRecorder.Resp {
  const recorder = recorderManager.recorders.find((item) => item.id === args.id)
  // TODO: 之后再处理
  if (recorder == null) throw new Error('404')

  return recorderToClient(recorder)
}

function addRecorder(args: API.addRecorder.Args): API.addRecorder.Resp {
  const recorder = addRecorderWithAutoIncrementId(args)
  recorder.extra.createTimestamp = Date.now()
  // TODO: 目前没必要性能优化，直接全量写回。另外可以考虑监听 manager 的事件来自动触发。
  return recorderToClient(recorder)
}

function updateRecorder(args: API.updateRecorder.Args): API.updateRecorder.Resp {
  const { id, ...data } = args
  const recorder = recorderManager.recorders.find((item) => item.id === id)
  // TODO: 之后再处理
  if (recorder == null) throw new Error('404')

  Object.assign(recorder, data)
  return recorderToClient(recorder)
}

async function removeRecorder(args: API.removeRecorder.Args): Promise<API.removeRecorder.Resp> {
  const recorder = recorderManager.recorders.find((item) => item.id === args.id)
  if (recorder == null) return null

  await recorderManager.removeRecorder(recorder)
  return null
}

async function startRecord(args: API.startRecord.Args): Promise<API.startRecord.Resp> {
  const recorder = recorderManager.recorders.find((item) => item.id === args.id)
  if (recorder == null) throw new Error('404')

  if (recorder.recordHandle == null) {
    await recorderManager.checkRecorder(recorder)
    if (!recorderManager.recorders.includes(recorder)) throw new Error('404')
  }

  return recorderToClient(recorder)
}

async function stopRecord(args: API.stopRecord.Args): Promise<API.stopRecord.Resp> {
  const recorder = recorderManager.recorders.find((item) => item.id === args.id)
  if (recorder == null) throw new Error('404')

  recorder.disableAutoCheck = true

  // 录制启动时会先进入 recording 状态，再创建句柄。等待已有的启动请求完成。
  if (recorder.state === 'recording' && recorder.recordHandle == null) {
    await startRecord(args)
  }
  await recorder.recordHandle?.stop('manual stop')
  if (!recorderManager.recorders.includes(recorder)) throw new Error('404')
  return recorderToClient(recorder)
}

// API 与外部系统的连接，负责将外部系统传递的数据解析为正确的参数后调用合适的 API 并返回结果

router
  .route('/recorders')
  .get(
    asyncRouteHandler(async (req, res) => {
      const page = getNumberFromQuery(req, 'page', { defaultValue: 1, min: 1 })
      const pageSize = getNumberFromQuery(req, 'pageSize', {
        defaultValue: 10,
        min: 1,
        max: 9999,
      })

      res.json({ payload: await getRecorders({ page, pageSize }) })
    }),
  )
  .post((req, res) => {
    // TODO: 这里的类型限制还是有些问题，Nullable 的 key（如 extra）如果没写在这也不会报错，之后想想怎么改
    const args = pick(
      // TODO: 这里先不做 schema 校验，以后再加
      (req.body ?? {}) as Omit<API.addRecorder.Args, 'id'>,
      'providerId',
      'channelId',
      'remarks',
      'disableAutoCheck',
      'disableProvideCommentsWhenRecording',
      'autoBurnDanmakuOnRecordStop',
      'quality',
      'streamPriorities',
      'sourcePriorities',
      'extra',
    )

    const channelId = typeof args.channelId === 'string' ? args.channelId.trim() : ''
    if (!/^[^\s/:?#]+$/.test(channelId)) {
      res.status(400).json({ message: 'A resolved channel ID is required' })
      return
    }

    if (!hasValidDanmakuSettings(args)) {
      res.status(400).json({ message: 'Danmaku settings must be booleans' })
      return
    }

    res.json({ payload: addRecorder({ ...args, channelId }) })
  })

router
  .route('/recorders/:id')
  .get((req, res) => {
    const { id } = req.params
    res.json({ payload: getRecorder({ id }) })
  })
  .patch((req, res) => {
    const { id } = req.params
    const patch = pick(
      // TODO: 这里先不做 schema 校验，以后再加
      req.body as Omit<API.updateRecorder.Args, 'id'>,
      'remarks',
      'disableAutoCheck',
      'disableProvideCommentsWhenRecording',
      'autoBurnDanmakuOnRecordStop',
      'quality',
      'streamPriorities',
      'sourcePriorities',
    )

    if (!hasValidDanmakuSettings(patch)) {
      res.status(400).json({ message: 'Danmaku settings must be booleans' })
      return
    }

    res.json({ payload: updateRecorder({ id, ...patch }) })
  })
  .delete(
    asyncRouteHandler(async (req, res) => {
      const { id } = req.params
      res.json({ payload: await removeRecorder({ id }) })
    }),
  )

router.route('/recorders/:id/start_record').post(
  asyncRouteHandler(async (req, res) => {
    const { id } = req.params
    res.json({ payload: await startRecord({ id }) })
  }),
)
router.route('/recorders/:id/stop_record').post(
  asyncRouteHandler(async (req, res) => {
    const { id } = req.params
    res.json({ payload: await stopRecord({ id }) })
  }),
)

export { router }
