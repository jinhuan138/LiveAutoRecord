import fs from 'fs'
import path from 'path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { Message } from './common'
import { redactFFmpegArgs } from './sensitive'

export interface RecordExtraData {
  meta: {
    title?: string
    recordStartTimestamp: number
    recordStopTimestamp?: number
    ffmpegArgs?: string[]
  }
  messages: Message[]
}

export interface RecordExtraDataController {
  readonly data: RecordExtraData
  addMessage: (message: Message) => void
  setMeta: (meta: Partial<RecordExtraData['meta']>) => void
  flush: () => Promise<void>
  finalize: () => Promise<void>
}

type LogEntry = { meta: RecordExtraData['meta'] } | Message
type WriteBatch = { buffer: Buffer; messages: Message[] }

const maxBatchSize = 500
const maxBatchDelay = 30_000

export function getRecordExtraDataPath(videoPath: string): string {
  return path.join(path.dirname(videoPath), path.basename(videoPath, path.extname(videoPath)) + '.弹幕.json')
}

export function getRecordExtraDataLogPath(videoPath: string): string {
  return getRecordExtraDataPath(videoPath) + '.tmp'
}

export function recordExtraDataExists(videoPath: string): boolean {
  return fs.existsSync(getRecordExtraDataLogPath(videoPath)) || fs.existsSync(getRecordExtraDataPath(videoPath))
}

export async function readRecordExtraData(videoPath: string): Promise<RecordExtraData> {
  const dataPath = getRecordExtraDataPath(videoPath)
  async function readJSON(): Promise<RecordExtraData> {
    return JSON.parse(await fs.promises.readFile(dataPath, 'utf8')) as RecordExtraData
  }

  try {
    return await readJSON()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  let meta: RecordExtraData['meta'] | undefined
  const messages: Message[] = []
  try {
    for await (const entry of readLogEntries(getRecordExtraDataLogPath(videoPath))) {
      if ('meta' in entry) meta = entry.meta
      else messages.push(entry)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    // The recording may have finished between the two reads.
    return readJSON()
  }

  if (meta == null) throw new Error('Recording metadata is missing')
  return { meta, messages }
}

async function* readLogEntries(logPath: string): AsyncGenerator<LogEntry> {
  let remaining = ''
  const stream = fs.createReadStream(logPath, { encoding: 'utf8' })
  for await (const chunk of stream) {
    const lines = (remaining + chunk).split('\n')
    remaining = lines.pop() ?? ''
    for (const line of lines) {
      yield JSON.parse(line) as LogEntry
    }
  }

  // The last line can be incomplete if the recording is still writing or was interrupted.
}

export function createRecordExtraDataController(videoPath: string): RecordExtraDataController {
  const dataPath = getRecordExtraDataPath(videoPath)
  const logPath = getRecordExtraDataLogPath(videoPath)
  let meta: RecordExtraData['meta'] = { recordStartTimestamp: Date.now() }
  let metaDirty = true
  const pending: Message[] = []
  let batch: WriteBatch | undefined
  let committedBytes = 0
  let timer: NodeJS.Timeout | undefined
  let writing: Promise<void> | undefined
  let finalizing: Promise<void> | undefined
  let finalized = false

  function createBatch(): WriteBatch {
    const messages = pending.slice(0, maxBatchSize)
    const entries: LogEntry[] = metaDirty ? [{ meta }, ...messages] : messages
    const buffer = Buffer.from(entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n')
    pending.splice(0, messages.length)
    metaDirty = false
    return { buffer, messages }
  }

  async function writePending() {
    while (batch != null || metaDirty || pending.length > 0) {
      batch ??= createBatch()
      const { buffer } = batch
      const handle = await fs.promises.open(logPath, committedBytes === 0 ? 'w' : 'r+')
      try {
        // Retry an interrupted batch at the same offset so a partial write cannot duplicate messages.
        let written = 0
        while (written < buffer.length) {
          const { bytesWritten } = await handle.write(
            buffer,
            written,
            buffer.length - written,
            committedBytes + written,
          )
          if (bytesWritten === 0) throw new Error('Could not write recording metadata')
          written += bytesWritten
        }
      } finally {
        await handle.close()
      }
      committedBytes += buffer.length
      batch = undefined
    }
  }

  function flush() {
    clearTimeout(timer)
    timer = undefined
    writing ??= writePending().finally(() => {
      writing = undefined
      if (batch == null && (metaDirty || pending.length > 0)) schedule(pending.length >= maxBatchSize)
    })
    return writing
  }

  function runScheduledFlush() {
    void flush().catch((error) => console.error('Failed to write recording metadata:', error))
  }

  function schedule(immediate: boolean) {
    if (writing != null) return
    if (immediate && batch == null) {
      runScheduledFlush()
      return
    }
    timer ??= setTimeout(runScheduledFlush, maxBatchDelay)
  }

  async function* createFinalJSON() {
    yield `{"meta":${JSON.stringify(meta)},"messages":[`
    let separator = ''
    for await (const entry of readLogEntries(logPath)) {
      if ('meta' in entry) continue
      yield separator + JSON.stringify(entry)
      separator = ','
    }
    yield ']}\n'
  }

  async function writeFinalJSON() {
    if (!finalized) {
      await flush()
      const tempPath = dataPath + '.writing'
      try {
        await pipeline(Readable.from(createFinalJSON()), fs.createWriteStream(tempPath))
        await fs.promises.rename(tempPath, dataPath)
        finalized = true
      } finally {
        await fs.promises.rm(tempPath, { force: true })
      }
    }
    await fs.promises.rm(logPath, { force: true })
  }

  return {
    get data() {
      if (finalized) return JSON.parse(fs.readFileSync(dataPath, 'utf8')) as RecordExtraData
      const messages: Message[] = []
      if (committedBytes > 0) {
        const content = fs.readFileSync(logPath).subarray(0, committedBytes).toString('utf8')
        for (const line of content.trimEnd().split('\n')) {
          const entry: LogEntry = JSON.parse(line)
          if (!('meta' in entry)) messages.push(entry)
        }
      }
      return { meta: { ...meta }, messages: messages.concat(batch?.messages ?? [], pending) }
    },
    addMessage(message) {
      if (finalizing || finalized) return
      pending.push(message)
      schedule(pending.length >= maxBatchSize)
    },
    setMeta(update) {
      if (finalizing || finalized) return
      meta = { ...meta, ...update }
      if (update.ffmpegArgs) meta.ffmpegArgs = redactFFmpegArgs(update.ffmpegArgs)
      metaDirty = true
      schedule(committedBytes === 0)
    },
    flush,
    finalize() {
      finalizing ??= writeFinalJSON().catch((error) => {
        finalizing = undefined
        throw error
      })
      return finalizing
    },
  }
}
