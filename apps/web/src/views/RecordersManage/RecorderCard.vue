<template>
  <el-card class="flex flex-col overflow-visible">
    <template #header>
      <div class="flex items-center gap-2">
        <span v-if="recorder.state === 'recording'" class="recording-dot" aria-hidden="true" />
        <h2 class="section-title m-0 min-w-0 truncate">
          {{ recorder.remarks || `${$t(`platform_name.${recorder.providerId}`)} ${recorder.channelId}` }}
        </h2>
      </div>
    </template>

    <div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 flex-grow text-sm">
      <span>{{ $t('recorder.platform') }}:</span>
      <span>{{ $t(`platform_name.${recorder.providerId}`) }}</span>

      <span>{{ $t('recorder.channel') }}:</span>
      <div>
        <a :href="recorder.channelURL" target="_blank" class="text-primary break-all hover:underline">
          {{ recorder.channelId }}
        </a>
      </div>

      <span>{{ $t('recorder.remarks') }}:</span>
      <span>{{ recorder.remarks }}</span>

      <span>{{ $t('recorder.state') }}:</span>
      <div>
        <el-tooltip v-if="ffmpegArgsDialogAvailable" :content="$t('recorder.ffmpeg_args_tip')">
          <el-button type="primary" link @click="ffmpegArgsDialogVisible = true">
            {{ stateText }}
          </el-button>
        </el-tooltip>
        <span v-else-if="recorder.checkFailed && recorder.state === 'idle'" class="text-danger">{{
          $t('recorder.checkFailed')
        }}</span>
        <span v-else>{{ stateText }}</span>

        <el-dialog
          v-model="ffmpegArgsDialogVisible"
          :title="$t('recorder.ffmpeg_args')"
          width="min(680px, 92vw)"
          append-to-body
        >
          <pre class="max-h-64 overflow-auto whitespace-pre-wrap break-all">{{
            recorder.recordHandle?.ffmpegArgs?.join(' ')
          }}</pre>
        </el-dialog>
      </div>

      <span :title="$t('recorder.disable_auto_check')">{{ $t('recorder.disable') }}:</span>
      <el-switch
        :model-value="recorder.disableAutoCheck ?? false"
        :aria-label="$t('recorder.disable_auto_check')"
        :loading="requestingDisableAutoCheck"
        @change="setDisableAutoCheck($event === true)"
      />
    </div>

    <div class="card-actions border-t flex-wrap justify-end">
      <el-button v-if="recorder.state === 'idle'" @click="startRecord" :loading="requestingRecord" size="small">
        {{ $t('recorder.refresh') }}
      </el-button>
      <el-button
        v-else
        type="warning"
        @click="stopRecord"
        :loading="requestingRecord"
        :disabled="recorder.state === 'stopping-record'"
        size="small"
      >
        {{ $t('recorder.stop') }}
      </el-button>

      <router-link :to="{ name: RouteNames.RecorderRecords, params: { id: recorder.id } }" tabindex="-1">
        <el-button size="small">
          {{ $t('recorder.history') }}
        </el-button>
      </router-link>

      <router-link :to="{ name: RouteNames.RecorderEdit, params: { id: recorder.id } }" tabindex="-1">
        <el-button size="small">
          {{ $t('common.settings') }}
        </el-button>
      </router-link>
      <el-button size="small" type="danger" @click="showDeleteDialog">
        {{ $t('common.delete') }}
      </el-button>
    </div>

    <el-dialog
      v-model="deleteDialogVisible"
      :title="$t('recorder.delete_title')"
      width="min(440px, 92vw)"
      :close-on-click-modal="!deleting"
      :close-on-press-escape="!deleting"
      :show-close="!deleting"
      append-to-body
    >
      {{ $t('recorder.delete_confirmation', { name: recorder.remarks || recorder.channelId }) }}
      <el-alert v-if="deleteFailed" class="mt-3" type="error" :title="$t('recorder.delete_failed')" :closable="false" />
      <template #footer>
        <el-button :disabled="deleting" @click="deleteDialogVisible = false">{{ $t('common.cancel') }}</el-button>
        <el-button type="danger" :loading="deleting" @click="removeRecorder">{{ $t('common.delete') }}</el-button>
      </template>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import type { ClientRecorder } from '@autorecord/http-server'
import { computed, ref } from 'vue'
import { RouteNames } from '../../router'
import { RecorderService } from '../../services/RecorderService'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const { recorder } = defineProps<{ recorder: ClientRecorder }>()
const ffmpegArgsDialogVisible = ref(false)
const ffmpegArgsDialogAvailable = computed(() => recorder.recordHandle?.ffmpegArgs != null)

const requestingRecord = ref(false)
const requestingDisableAutoCheck = ref(false)
const deleteDialogVisible = ref(false)
const deleting = ref(false)
const deleteFailed = ref(false)

const showDeleteDialog = () => {
  deleteFailed.value = false
  deleteDialogVisible.value = true
}

const removeRecorder = async () => {
  if (deleting.value) return
  deleting.value = true
  deleteFailed.value = false
  try {
    await RecorderService.removeRecorder(recorder.id)
    deleteDialogVisible.value = false
  } catch {
    deleteFailed.value = true
  } finally {
    deleting.value = false
  }
}

const stateText = computed(
  () =>
    t(`recorder.state_${recorder.state}`) +
    (recorder.state === 'recording' && recorder.usedSource ? ` ${recorder.usedSource} / ${recorder.usedStream}` : ''),
)

const startRecord = async () => {
  requestingRecord.value = true
  try {
    await RecorderService.startRecord(recorder.id)
  } finally {
    requestingRecord.value = false
  }
}

const stopRecord = async () => {
  requestingRecord.value = true
  try {
    await RecorderService.stopRecord(recorder.id)
  } finally {
    requestingRecord.value = false
  }
}

const setDisableAutoCheck = async (value: boolean) => {
  requestingDisableAutoCheck.value = true
  try {
    await RecorderService.updateRecorder({
      id: recorder.id,
      disableAutoCheck: value,
    })
  } finally {
    requestingDisableAutoCheck.value = false
  }
}
</script>
