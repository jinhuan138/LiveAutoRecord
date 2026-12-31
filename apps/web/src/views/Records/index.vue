<template>
  <el-card class="m-4">
    <h2 class="section-title my-2 flex flex-wrap items-center justify-between gap-4">
      <div class="flex items-center">
        <el-button text class="mr-2" :aria-label="$t('common.cancel')" @click="$router.back">
          <i class="mdi mdi-arrow-left" aria-hidden="true" />
        </el-button>
        <span>{{ $t('records.record_history') }}</span>
        <el-button
          class="ml-4"
          size="small"
          type="primary"
          plain
          :disabled="isOffline"
          @click="clearInvalidWarnVisible = true"
        >
          {{ $t('records.clean_invalid_record') }}
        </el-button>

        <el-dialog
          v-model="clearInvalidWarnVisible"
          :title="$t('records.note')"
          width="min(480px, 92vw)"
          :close-on-click-modal="!requestingClearInvalid"
          :close-on-press-escape="!requestingClearInvalid"
          :show-close="!requestingClearInvalid"
          append-to-body
        >
          {{ $t('records.clean_invalid_record_tip') }}
          <template #footer>
            <el-button :disabled="requestingClearInvalid" @click="clearInvalidWarnVisible = false">
              {{ $t('common.cancel') }}
            </el-button>
            <el-button type="danger" :loading="requestingClearInvalid" @click="clearInvalid">
              {{ $t('common.confirm') }}
            </el-button>
          </template>
        </el-dialog>
      </div>

      <el-input
        class="max-w-96"
        v-model="search"
        :aria-label="$t('records.search')"
        :placeholder="$t('records.search')"
      />
    </h2>

    <el-alert
      v-if="alert"
      class="m-4"
      :type="alert.type"
      :title="alert.text"
      closable
      @close="alert = false"
    ></el-alert>

    <el-table
      v-loading="loading"
      :data="records"
      row-key="id"
      stripe
      :default-sort="{ prop: 'startTimestamp', order: 'descending' }"
      @sort-change="onSortChange"
    >
      <el-table-column
        prop="startTimestamp"
        :label="$t('records.field_start_time')"
        sortable="custom"
        :sort-orders="sortOrders"
        :width="$i18n.locale.startsWith('zh') ? 160 : 200"
      >
        <template #default="{ row }">{{ format(row.startTimestamp, 'yyyy/MM/dd HH:mm:ss') }}</template>
      </el-table-column>
      <el-table-column
        prop="stopTimestamp"
        :label="$t('records.field_end_time')"
        sortable="custom"
        :sort-orders="sortOrders"
        :width="$i18n.locale.startsWith('zh') ? 160 : 200"
      >
        <template #default="{ row }">{{
          row.stopTimestamp ? format(row.stopTimestamp, 'yyyy/MM/dd HH:mm:ss') : '/'
        }}</template>
      </el-table-column>
      <el-table-column
        prop="totalTime"
        :label="$t('records.field_duration')"
        sortable="custom"
        :sort-orders="sortOrders"
        width="144"
      >
        <template #default="{ row }">{{ row.stopTimestamp ? formatInterval(row) : '/' }}</template>
      </el-table-column>
      <el-table-column
        prop="stopReason"
        :label="$t('records.field_stop_reason')"
        sortable="custom"
        :sort-orders="sortOrders"
        width="140"
      >
        <template #default="{ row }">{{ row.stopReason ?? '/' }}</template>
      </el-table-column>
      <el-table-column prop="savePath" :label="$t('records.field_path')" min-width="220">
        <template #default="{ row: record }">
          <button
            v-if="canOpenRecordDirectory && record.savePath"
            type="button"
            class="text-primary text-left break-words underline"
            :title="$t('records.open_directory')"
            @click="openRecordDirectory(record.id)"
          >
            {{ record.savePath }}
          </button>
          <span v-else>{{ record.savePath }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="$t('records.field_action')" :width="$i18n.locale.startsWith('zh') ? 420 : 560">
        <template #default="{ row: record }">
          <div class="flex flex-wrap items-center gap-1">
            <component
              :is="!record.isFileExists ? 'span' : 'router-link'"
              :to="{ name: RouteNames.Player, query: { id: record.id } }"
              target="_blank"
              tabindex="-1"
              :title="!record.isFileExists ? $t('records.file_not_exists') : ''"
            >
              <el-button size="small" text :disabled="!record.isFileExists">{{ $t('records.play') }}</el-button>
            </component>

            <span :title="!record.isFileExists ? $t('records.file_not_exists') : ''">
              <el-button
                @click="genSRT(record)"
                size="small"
                text
                :loading="record.generatingSRT"
                :disabled="!record.isFileExists"
              >
                {{ $t('records.generate_srt') }}
              </el-button>
            </span>

            <el-button @click="genASS(record)" size="small" text :loading="record.generatingASS">
              {{ $t('records.generate_ass') }}
            </el-button>

            <el-button
              v-if="isBurning(record)"
              @click="cancelBurn(record)"
              size="small"
              text
              type="primary"
              :title="$t('records.burn_cancel')"
            >
              {{
                burnTasks[record.id]?.status === 'queued'
                  ? $t('records.burn_queued')
                  : $t('records.burn_running', { progress: Math.floor((burnTasks[record.id]?.progress ?? 0) * 100) })
              }}
            </el-button>
            <span v-else :title="!record.isFileExists ? $t('records.file_not_exists') : ''">
              <el-button @click="startBurn(record)" size="small" text :disabled="!record.isFileExists">
                {{ $t('records.burn_danmaku') }}
              </el-button>
            </span>
          </div>
        </template>
      </el-table-column>
    </el-table>
    <div class="records-pagination">
      <el-pagination
        v-model:current-page="page"
        v-model:page-size="pageSize"
        :page-sizes="[10, 25, 50, 100]"
        :total="total"
        layout="total, sizes, prev, pager, next"
      />
    </div>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { API, ClientRecord, DanmakuBurnTask } from '@autorecord/http-server'
import { isAxiosError } from 'axios'
import { intervalToDuration } from 'date-fns'
import { RouteNames } from '../../router'
import { ClientService } from '../../services/ClientService'
import { isOffline, LARServerService } from '../../services/LARServerService'
import { useEffectInLifecycle } from '../../hooks'
import { InteractionService } from '../../services/InteractionService'
import { useI18n } from 'vue-i18n'
import { useDateFNS } from '../../i18n'

const { locale, t } = useI18n()
const { format, formatDuration } = useDateFNS()
const route = useRoute()
const router = useRouter()
const clientAPI = ClientService.getClientAPI()
const canOpenRecordDirectory = typeof clientAPI?.openRecordDirectory === 'function'
const recorderId = computed(() => (route.name === RouteNames.RecorderRecords ? String(route.params.id) : undefined))

type Record = ClientRecord & { generatingSRT?: boolean; generatingASS?: boolean }
type RecordSort = {
  key: NonNullable<API.getRecords.Args['sortBy']>
  order: NonNullable<API.getRecords.Args['sortOrder']>
}
const records = ref<Record[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(25)
const sortBy = ref<RecordSort[]>([{ key: 'startTimestamp', order: 'desc' }])
const sortOrders: ('ascending' | 'descending')[] = ['ascending', 'descending']

function onSortChange({ prop, order }: { prop: RecordSort['key']; order: 'ascending' | 'descending' }) {
  const nextOrder: RecordSort['order'] = order === 'ascending' ? 'asc' : 'desc'
  if (sortBy.value[0].key === prop && sortBy.value[0].order === nextOrder) return
  page.value = 1
  sortBy.value = [{ key: prop, order: nextOrder }]
}

const loading = ref(!isOffline)
const clearInvalidWarnVisible = ref(false)
const requestingClearInvalid = ref(false)
const alert = ref<false | { type: 'success' | 'error'; text: string }>(false)
const search = ref('')
const appliedSearch = ref('')
const refreshKey = ref(0)
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const burnTasks = reactive<{ [recordId: string]: DanmakuBurnTask }>({})

watch(search, (value, _, onCleanup) => {
  const timeout = setTimeout(() => {
    const query = value.trim()
    if (appliedSearch.value === query) return
    page.value = 1
    appliedSearch.value = query
  }, 250)
  onCleanup(() => clearTimeout(timeout))
})

watch(recorderId, () => {
  page.value = 1
})

useEffectInLifecycle(() => {
  return InteractionService.onEscapeWhenBody(() => router.back())
})

useEffectInLifecycle(() => {
  const subscription = LARServerService.getServerMessages().subscribe((msg) => {
    if (msg.event !== 'danmaku_burn_task_update') return
    const prevStatus = burnTasks[msg.task.recordId]?.status
    burnTasks[msg.task.recordId] = msg.task
    if (prevStatus === msg.task.status) return

    // 只提示本页面内的录像，避免在某个录制器的录像页里提示别的录制器的任务
    if (!records.value.some((record: Record) => record.id === msg.task.recordId)) return
    if (msg.task.status === 'success') {
      alert.value = {
        type: 'success',
        text: t('records.burn_success', {
          file: msg.task.outputFileName,
          rendered: msg.task.renderedComments,
          total: msg.task.totalComments,
        }),
      }
    } else if (msg.task.status === 'failed') {
      alert.value = { type: 'error', text: getBurnErrorText(msg.task) }
    }
  })
  return () => subscription.unsubscribe()
})

const isBurning = (record: Record) => {
  const status = burnTasks[record.id]?.status
  return status === 'queued' || status === 'running'
}

function getBurnErrorText(task: DanmakuBurnTask) {
  switch (task.errorCode) {
    case 'NO_DANMAKU':
      return t('records.burn_no_danmaku')
    case 'NO_LIBASS':
      return t('records.burn_no_libass')
    default:
      return t('records.burn_failed', { error: task.error })
  }
}

watch(
  [page, pageSize, sortBy, appliedSearch, recorderId, locale, refreshKey],
  async (_, __, onCleanup) => {
    if (isOffline) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    const sort = sortBy.value[0]
    loading.value = true
    records.value = []
    try {
      const result = await LARServerService.getRecords(
        {
          recorderId: recorderId.value,
          page: page.value,
          pageSize: pageSize.value,
          search: appliedSearch.value || undefined,
          timeZone,
          locale: locale.value,
          sortBy: sort?.key ?? 'startTimestamp',
          sortOrder: sort?.order ?? 'desc',
        },
        controller.signal,
      )
      if (controller.signal.aborted) return

      total.value = result.total
      records.value = result.items
      const lastPage = Math.max(1, result.totalPage)
      if (page.value > lastPage) page.value = lastPage
    } catch (err) {
      if (!controller.signal.aborted) alert.value = { type: 'error', text: getRequestErrorText(err) }
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)

onMounted(async () => {
  if (isOffline) return
  try {
    const tasks = await LARServerService.getDanmakuBurnTasks({})
    tasks.forEach((task) => (burnTasks[task.recordId] ??= task))
  } catch (err) {
    alert.value = { type: 'error', text: getRequestErrorText(err) }
  }
})

const openRecordDirectory = async (recordId: string) => {
  if (!clientAPI) return

  const opened = await clientAPI.openRecordDirectory(recordId).catch(() => false)
  if (!opened) alert.value = { type: 'error', text: t('records.open_directory_failed') }
}

const genSRT = async (record: Record) => {
  if (record.generatingSRT) return
  record.generatingSRT = true
  try {
    const file = await LARServerService.createRecordSRT({ id: record.id })
    alert.value = { type: 'success', text: t('records.file_generated', { file }) }
  } catch (err) {
    alert.value = { type: 'error', text: getRequestErrorText(err) }
  } finally {
    record.generatingSRT = false
  }
}

const genASS = async (record: Record) => {
  if (record.generatingASS) return
  record.generatingASS = true
  try {
    const file = await LARServerService.createRecordASS({ id: record.id })
    alert.value = { type: 'success', text: t('records.file_generated', { file }) }
  } catch (err) {
    alert.value = { type: 'error', text: getRequestErrorText(err) }
  } finally {
    record.generatingASS = false
  }
}

const startBurn = async (record: Record) => {
  try {
    burnTasks[record.id] = await LARServerService.startDanmakuBurn({ id: record.id })
  } catch (err) {
    alert.value = { type: 'error', text: getRequestErrorText(err) }
  }
}

const cancelBurn = async (record: Record) => {
  const task = await LARServerService.cancelDanmakuBurn({ id: record.id })
  if (task) burnTasks[record.id] = task
}

function getRequestErrorText(err: unknown) {
  if (isAxiosError(err) && err.response?.status === 404) return t('records.danmaku_file_not_exists')
  const data = isAxiosError(err) ? err.response?.data : undefined
  if (data != null && typeof data === 'object' && 'error' in data) return String(data.error)
  return err instanceof Error ? err.message : String(err)
}

const clearInvalid = async () => {
  requestingClearInvalid.value = true
  try {
    const count = await LARServerService.clearInvalidRecords({ recorderId: recorderId.value })
    alert.value = { type: 'success', text: t('records.invalid_record_removed', { count }) }
    clearInvalidWarnVisible.value = false
    refreshKey.value++
  } catch (err) {
    alert.value = { type: 'error', text: getRequestErrorText(err) }
  } finally {
    requestingClearInvalid.value = false
  }
}

function formatInterval(record: ClientRecord) {
  const stopTimestamp = record.stopTimestamp ?? record.startTimestamp
  const time = stopTimestamp - record.startTimestamp

  const duration = intervalToDuration({
    start: record.startTimestamp,
    // formatDuration 无法处理小于 1s 的情况
    end: Math.max(record.startTimestamp + 1000, record.stopTimestamp ?? 0),
  })
  if (time >= 60e3) {
    duration.seconds = 0
  }

  return formatDuration(duration)
}
</script>
