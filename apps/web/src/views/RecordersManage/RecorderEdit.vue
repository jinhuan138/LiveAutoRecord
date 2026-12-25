<template>
  <el-card class="mx-auto my-4 max-w-xl">
    <h2 class="section-title">
      <template v-if="isCreating">{{ $t('edit.create_title') }}</template>
      <template v-else>{{ $t('edit.edit_title') }} {{ recorderId }}</template>
    </h2>

    <div>
      <div v-if="loading" class="text-center p-4">
        <el-progress :percentage="100" :show-text="false" indeterminate />
      </div>

      <el-form v-else label-position="top" @submit.prevent>
        <el-form-item :label="$t('recorder.platform')" required>
          <el-select v-model="recorder.providerId" :disabled="!isCreating">
            <el-option
              v-for="item in providers"
              :key="item.id"
              :label="$t(`platform_name.${item.id}`)"
              :value="item.id"
            />
          </el-select>
        </el-form-item>

        <el-form-item :label="$t('recorder.channel')" required>
          <el-input
            class="w-full"
            :model-value="recorder.channelId"
            @update:model-value="onChannelIdInputting"
            @keydown.enter.prevent="onChannelIdInputEnd"
            @blur="onChannelIdInputEnd"
            :disabled="!isCreating || operating"
            v-loading="parsing"
          />
          <p class="field-hint">{{ parseState ?? $t('edit.channel_input_hint') }}</p>
        </el-form-item>

        <el-form-item :label="$t('recorder.remarks')">
          <el-input v-model="recorder.remarks" />
        </el-form-item>

        <el-form-item :label="$t('recorder.quality')" required>
          <el-select class="w-full" v-model="recorder.quality">
            <el-option v-for="item in Qualities" :key="item" :label="$t(`quality.${item}`)" :value="item" />
          </el-select>
          <p class="field-hint">{{ $t('edit.quality_input_hint') }}</p>
        </el-form-item>

        <el-form-item :label="$t('recorder.stream_priority')">
          <el-select class="w-full" multiple v-model="recorder.streamPriorities" clearable>
            <el-option v-for="item in recorder.availableStreams" :key="item" :label="item" :value="item" />
          </el-select>
          <p class="field-hint">{{ $t('edit.stream_priority_input_hint') }}</p>
        </el-form-item>

        <el-form-item :label="$t('recorder.source_priority')">
          <el-select class="w-full" multiple v-model="recorder.sourcePriorities" clearable>
            <el-option v-for="item in recorder.availableSources" :key="item" :label="item" :value="item" />
          </el-select>
          <p class="field-hint">{{ $t('edit.source_priority_input_hint') }}</p>
        </el-form-item>

        <el-form-item>
          <el-checkbox v-model="recordDanmaku" :label="$t('recorder.record_danmaku')" />
          <p class="field-hint">{{ $t('recorder.record_danmaku_hint') }}</p>
        </el-form-item>
        <el-checkbox
          v-model="recorder.autoBurnDanmakuOnRecordStop"
          :disabled="!recordDanmaku"
          :label="$t('recorder.auto_burn_danmaku')"
        />
        <el-checkbox v-model="recorder.disableAutoCheck" :label="$t('recorder.disable_auto_check')" />
      </el-form>
    </div>

    <div class="card-actions border-t justify-end">
      <el-button
        type="primary"
        @click="applyOrAddRecorder"
        :loading="operating || parsing"
        :disabled="isOffline || operating"
      >
        {{ parsing ? $t('edit.waiting_for_parsing') : isCreating ? $t('common.add') : $t('common.apply') }}
      </el-button>
      <el-button @click="$router.back" :disabled="operating">{{ $t('common.cancel') }}</el-button>
    </div>
  </el-card>
</template>

<script setup lang="ts">
import type { API, ClientRecorder } from '@autorecord/http-server'
import { debounce } from 'lodash-es'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useEffectInLifecycle } from '../../hooks'
import { RouteNames } from '../../router'
import { InteractionService } from '../../services/InteractionService'
import { isOffline, LARServerService } from '../../services/LARServerService'
import { RecorderService } from '../../services/RecorderService'
import { useI18n } from 'vue-i18n'

// TODO: manager 现在引入了 ffmpeg-static，不适合直接被 web 引入，需要重构调整，
// 这里先直接手动定义一个一样的。
// import { Qualities } from '@autorecord/manager'
const Qualities = ['lowest', 'low', 'medium', 'high', 'highest'] as const
// TODO: 这个应该是从服务器拉取一个支持的 providers 列表，临时手写下
type ProviderInfo = { id: string }
const providers: ProviderInfo[] = [{ id: 'DouYu' }, { id: 'Bilibili' }, { id: 'HuYa' }, { id: 'DouYin' }]
const defaultProviderId = providers[0].id

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const recorderId = String(route.params.id)
const isCreating = route.name === RouteNames.NewRecorder
const loading = ref(!isCreating)
const recorder = reactive<Partial<ClientRecorder> & API.addRecorder.Args & API.updateRecorder.Args>({
  providerId: defaultProviderId,
  channelId: '',
  quality: 'highest',
  streamPriorities: [],
  sourcePriorities: [],
})

const recordDanmaku = computed({
  get: () => !recorder.disableProvideCommentsWhenRecording,
  set: (enabled: boolean) => {
    recorder.disableProvideCommentsWhenRecording = !enabled
  },
})

useEffectInLifecycle(() => {
  return InteractionService.onEscapeWhenBody(() => router.back())
})

onMounted(async () => {
  if (isCreating) return

  const res = await RecorderService.getReactiveRecorder(recorderId)
  Object.assign(recorder, res)
  loading.value = false
})

const parsing = ref(false)
const parseState = ref<string>()
let inputRevision = 0
let pendingParse: { revision: number; result: Promise<boolean> } | undefined
const parseChannelURL = (): Promise<boolean> => {
  const url = recorder.channelId.match(/https?:\/\/[^\s<>"()\[\]，。！？；、）】》]+/i)?.[0]
  if (isOffline || !url) return Promise.resolve(false)

  const revision = inputRevision
  if (pendingParse?.revision === revision) return pendingParse.result

  parseState.value = `${t('edit.parse_state_parsing')} ${url}`
  parsing.value = true
  const result = LARServerService.resolveChannel({ channelURL: url })
    .catch(() => null)
    .then((res) => {
      if (revision !== inputRevision) return false
      if (!res) {
        parseState.value = `${t('edit.parse_state_error')}: ${url}`
        return false
      }

      recorder.providerId = res.providerId
      recorder.channelId = res.channelId
      if (!recorder.remarks?.trim()) recorder.remarks = res.owner
      parseState.value = `${t('edit.parse_state_parsed')}: ${res.providerId} / ${res.channelId} / ${res.owner}`
      return true
    })
    .finally(() => {
      if (revision === inputRevision) parsing.value = false
      if (pendingParse?.revision === revision) pendingParse = undefined
    })
  pendingParse = { revision, result }
  return result
}
const debouncedParseChannelURL = debounce(parseChannelURL, 500)

const onChannelIdInputting = (value: string) => {
  recorder.channelId = value
  inputRevision++
  parsing.value = false
  parseState.value = undefined
  debouncedParseChannelURL()
}
const onChannelIdInputEnd = () => {
  debouncedParseChannelURL.flush()
}

const operating = ref(false)

const applyOrAddRecorder = async () => {
  if (operating.value) return
  operating.value = true
  try {
    if (isCreating) {
      debouncedParseChannelURL.cancel()
      if (!/^[^\s/:?#]+$/.test(recorder.channelId.trim()) && !(await parseChannelURL())) {
        parseState.value ??= t('edit.parse_state_error')
        return
      }
      await RecorderService.addRecorder({ ...recorder, channelId: recorder.channelId.trim() })
    } else {
      await RecorderService.updateRecorder({ ...recorder, id: recorderId })
    }
    router.back()
  } finally {
    operating.value = false
  }
}
</script>
