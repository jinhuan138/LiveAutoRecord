<template>
  <el-card class="mx-auto my-4 max-w-2xl">
    <h2 class="section-title flex gap-3 items-center">
      {{ t('settings.global_recording_settings') }}
      <el-button v-if="!isOffline && isChanged" size="small" type="primary" plain @click="reset">
        {{ t('common.reset') }}
      </el-button>
    </h2>

    <div>
      <div v-if="!manager" class="text-center p-4">
        <el-progress :percentage="100" :show-text="false" indeterminate />
      </div>

      <el-form v-else label-position="top" @submit.prevent>
        <el-form-item :label="t('settings.save_path_rule')">
          <el-input v-model="manager.savePathRule">
            <template #suffix>
              <el-button
                text
                @click="savePathRuleAlertVisible = !savePathRuleAlertVisible"
                :aria-label="t('settings.spr_alert_title')"
                ><i class="mdi mdi-help-circle" aria-hidden="true"
              /></el-button>
              <el-button v-if="isClient" text @click="selectSaveDirectory" :aria-label="t('settings.save_path_rule')"
                ><i class="mdi mdi-folder-open" aria-hidden="true"
              /></el-button>
            </template>
          </el-input>
        </el-form-item>
        <el-alert v-if="savePathRuleAlertVisible" type="info" @close="savePathRuleAlertVisible = false">
          <strong>{{ t('settings.spr_alert_title') }}</strong>
          <p class="text-sm my-2">{{ t('settings.spr_alert_subtitle') }}</p>
          <table class="settings-table">
            <thead>
              <tr>
                <th class="text-left">{{ t('settings.filed_name') }}</th>
                <th class="text-left">{{ t('settings.filed_value') }}</th>
              </tr>
            </thead>

            <tbody>
              <tr>
                <td>platform</td>
                <td>{{ t('settings.field_platform_hint') }}</td>
              </tr>
              <tr>
                <td>channelId</td>
                <td>{{ t('settings.field_channel_hint') }}</td>
              </tr>
              <tr>
                <td>title</td>
                <td>{{ t('settings.field_title_hint') }}</td>
              </tr>
              <tr>
                <td>owner</td>
                <td>{{ t('settings.field_owner_hint') }}</td>
              </tr>
              <tr>
                <td>remarks</td>
                <td>{{ t('settings.field_remarks_hint') }}</td>
              </tr>
              <tr>
                <td>year</td>
                <td>{{ t('settings.field_year_hint') }}</td>
              </tr>
              <tr>
                <td>month</td>
                <td>{{ t('settings.field_month_hint') }}</td>
              </tr>
              <tr>
                <td>date</td>
                <td>{{ t('settings.field_date_hint') }}</td>
              </tr>
              <tr>
                <td>hour</td>
                <td>{{ t('settings.field_hour_hint') }}</td>
              </tr>
              <tr>
                <td>min</td>
                <td>{{ t('settings.field_min_hint') }}</td>
              </tr>
              <tr>
                <td>sec</td>
                <td>{{ t('settings.field_sec_hint') }}</td>
              </tr>
            </tbody>
          </table>
        </el-alert>

        <el-checkbox
          v-model="manager.autoRemoveSystemReservedChars"
          :label="t('settings.auto_remove_reserved_chars')"
        />

        <el-button
          class="mb-3"
          size="small"
          type="primary"
          plain
          :disabled="isOffline || !manager.savePathRule || previewingSavePath"
          :loading="previewingSavePath"
          @click="previewSavePath"
        >
          {{ t('settings.save_path_preview') }}
        </el-button>
        <div v-if="currentSavePathPreview" class="mb-3" role="status">
          <p v-if="currentSavePathPreview.path" class="break-all font-mono">{{ currentSavePathPreview.path }}</p>
          <p v-else class="text-error">
            {{
              t(
                currentSavePathPreview.path === ''
                  ? 'settings.save_path_preview_empty'
                  : 'settings.save_path_preview_failed',
              )
            }}
          </p>
        </div>

        <el-form-item :label="t('settings.ffmpeg_output_args')">
          <el-input v-model="manager.ffmpegOutputArgs" />
        </el-form-item>

        <el-checkbox v-model="manager.autoCheckLiveStatusAndRecord" :label="t('settings.auto_check_and_record')" />

        <el-form-item v-if="manager.autoCheckLiveStatusAndRecord" :label="t('settings.check_interval')">
          <el-input-number v-model="manager.autoCheckInterval" />
        </el-form-item>
      </el-form>
    </div>

    <h2 class="section-title">{{ t('settings.app_settings') }}</h2>

    <div>
      <div v-if="!settings" class="text-center p-4">
        <el-progress :percentage="100" :show-text="false" indeterminate />
      </div>

      <el-form v-else label-position="top" @submit.prevent>
        <el-form-item label="语言 - Language">
          <el-select class="mb-2" v-model="innerLocale">
            <el-option
              v-for="item in [
                { name: '简体中文', value: 'zh' },
                { name: 'Русский язык', value: 'ru' },
                { name: 'English', value: 'en' },
              ]"
              :key="item.value"
              :label="item.name"
              :value="item.value"
            />
          </el-select>
        </el-form-item>

        <el-form-item v-if="isClient">
          <el-checkbox v-model="settings.notExitOnAllWindowsClosed" :label="t('settings.close_to_tray')" />
        </el-form-item>

        <el-checkbox v-model="settings.autoRemoveRecordWhenTinySize" :label="t('settings.auto_remove_empty_record')" />

        <el-checkbox v-model="settings.srtShowSender" :label="t('settings.srt_show_sender')" />

        <el-checkbox v-model="settings.noticeOnRecordStart" :label="t('settings.notify_when_record_start')" />

        <el-form-item v-if="settings.noticeOnRecordStart" :label="t('settings.notice_format')">
          <el-input v-model="settings.noticeFormat" :placeholder="t('settings.default_notice_format')">
            <template #suffix>
              <el-button
                text
                @click="noticeFormatAlertVisible = !noticeFormatAlertVisible"
                :aria-label="t('settings.nf_alert_title')"
                ><i class="mdi mdi-help-circle" aria-hidden="true"
              /></el-button>
            </template>
          </el-input>
        </el-form-item>
        <el-alert v-if="noticeFormatAlertVisible" type="info" @close="noticeFormatAlertVisible = false">
          <strong>{{ t('settings.nf_alert_title') }}</strong>
          <p class="text-sm my-2">{{ t('settings.nf_alert_subtitle') }}</p>
          <table class="settings-table">
            <thead>
              <tr>
                <th class="text-left">{{ t('settings.filed_name') }}</th>
                <th class="text-left">{{ t('settings.filed_value') }}</th>
              </tr>
            </thead>

            <tbody>
              <tr>
                <td>platform</td>
                <td>{{ t('settings.field_platform_hint') }}</td>
              </tr>
              <tr>
                <td>channelId</td>
                <td>{{ t('settings.field_channel_hint') }}</td>
              </tr>
              <tr>
                <td>remarks</td>
                <td>{{ t('settings.field_remarks_hint') }}</td>
              </tr>
            </tbody>
          </table>
        </el-alert>

        <el-checkbox v-model="settings.debugMode" :label="t('settings.debug_mode')" />
      </el-form>
    </div>

    <h2 class="section-title">{{ t('settings.danmaku_burn') }}</h2>

    <div>
      <div v-if="!settings || !danmakuStyle" class="text-center p-4">
        <el-progress :percentage="100" :show-text="false" indeterminate />
      </div>

      <el-form v-else label-position="top" @submit.prevent>
        <el-form-item :label="t('settings.danmaku_burn_encoder')">
          <el-select class="mt-2" v-model="settings.danmakuBurnEncoder">
            <el-option
              v-for="item in danmakuBurnEncoders.map((value) => ({ value, title: t(`settings.encoder_${value}`) }))"
              :key="item.value"
              :label="item.title"
              :value="item.value"
            />
          </el-select>
          <p class="field-hint">{{ t('settings.danmaku_burn_encoder_hint') }}</p>
        </el-form-item>

        <el-form-item :label="t('settings.danmaku_font_name')">
          <el-input
            class="mt-2"
            v-model="danmakuStyle.fontName"
            :placeholder="t('settings.danmaku_font_name_placeholder')"
          />
        </el-form-item>

        <div class="grid grid-cols-2 gap-x-4">
          <el-form-item :label="t('settings.danmaku_font_size')">
            <el-input-number placeholder="36" v-model="danmakuStyle.fontSize" />
          </el-form-item>
          <el-form-item :label="t('settings.danmaku_opacity')">
            <el-input-number placeholder="0.8" :step="0.1" v-model="danmakuStyle.opacity" />
          </el-form-item>
          <el-form-item :label="t('settings.danmaku_scroll_duration')">
            <el-input-number placeholder="10" v-model="danmakuStyle.scrollDuration" />
          </el-form-item>
          <el-form-item :label="t('settings.danmaku_display_area')">
            <el-input-number placeholder="0.5" :step="0.1" v-model="danmakuStyle.displayAreaRatio" />
          </el-form-item>
          <el-form-item :label="t('settings.danmaku_time_offset')">
            <el-input-number placeholder="0" :step="500" v-model="danmakuStyle.timeOffset" />
          </el-form-item>
        </div>
      </el-form>
    </div>

    <h2 class="section-title">{{ t('settings.provider_auth') }}</h2>

    <div>
      <div v-if="!providers && !isOffline" class="text-center p-4">
        <el-progress :percentage="100" :show-text="false" indeterminate />
      </div>

      <div v-else>
        <div v-for="provider in providersWithAuth" :key="provider.id" class="mb-6">
          <div class="text-subtitle-1 font-weight-bold mb-2">
            {{ t(`platform_name.${provider.id}`) }}
          </div>

          <el-tag
            :type="providerAuthStatuses[provider.id]?.isAuthenticated ? 'success' : 'info'"
            size="small"
            class="mb-2"
          >
            {{
              providerAuthStatuses[provider.id]?.isAuthenticated
                ? t('settings.auth_logged_in', { name: providerAuthStatuses[provider.id]?.description })
                : t('settings.auth_not_logged_in')
            }}
          </el-tag>

          <template v-for="field in provider.authFields" :key="field.key">
            <el-form-item v-if="field.type === 'textarea'" :label="field.label">
              <el-input
                :placeholder="field.placeholder"
                v-model="providerAuthInputs[provider.id][field.key]"
                class="mb-2"
                type="textarea"
                :autosize="{ minRows: 2 }"
                :rows="2"
              />
            </el-form-item>
            <el-form-item v-else :label="field.label">
              <el-input
                :placeholder="field.placeholder"
                :type="field.type === 'password' ? 'password' : 'text'"
                v-model="providerAuthInputs[provider.id][field.key]"
                class="mb-2"
              />
            </el-form-item>
          </template>

          <div class="flex gap-2 mt-2">
            <el-button
              size="small"
              type="primary"
              plain
              @click="saveProviderAuth(provider.id)"
              :loading="authOperating[provider.id]"
            >
              {{ t('settings.auth_save') }}
            </el-button>
            <el-button
              v-if="provider.hasAuthFlow"
              size="small"
              type="primary"
              plain
              @click="browserLogin(provider.id)"
              :loading="authLoggingIn[provider.id]"
            >
              {{ t('settings.auth_browser_login') }}
            </el-button>
            <el-button size="small" text @click="clearProviderAuth(provider.id)" :loading="authOperating[provider.id]">
              {{ t('settings.auth_clear') }}
            </el-button>
          </div>

          <el-divider class="mt-4" />
        </div>
      </div>
    </div>

    <h2 class="section-title">{{ t('settings.about') }}</h2>

    <div>
      <table class="settings-table">
        <tbody>
          <tr>
            <td>{{ t('settings.version') }}</td>
            <td>
              v{{ version }}
              <el-button
                v-if="isClient"
                class="ml-4"
                size="small"
                type="primary"
                plain
                :loading="checkingUpdate"
                @click="checkForUpdates"
              >
                {{ t('settings.check_update') }}
              </el-button>
              <div v-if="updateStatusText" class="my-2 max-w-sm">
                <div role="status">{{ updateStatusText }}</div>
                <el-progress
                  v-if="updateStatus.state === 'downloading'"
                  class="mt-1"
                  :aria-label="t('settings.update_downloading', { version: updateStatus.version })"
                  :indeterminate="updateStatus.percent === null"
                  :percentage="updateStatus.percent ?? 0"
                  :show-text="false"
                />
              </div>
            </td>
          </tr>
          <tr>
            <td>{{ t('settings.open_source') }}</td>
            <td>
              <a href="https://github.com/WhiteMinds/LiveAutoRecord" target="_blank">
                https://github.com/WhiteMinds/LiveAutoRecord
              </a>
            </td>
          </tr>
          <tr>
            <td>{{ t('settings.feedback') }}</td>
            <td>
              <a href="https://github.com/jinhuan138/LiveAutoRecord/issues" target="_blank">
                https://github.com/jinhuan138/LiveAutoRecord/issues
              </a>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="card-actions border-t justify-end">
      <el-button type="primary" :disabled="isOffline" @click="apply">{{ t('common.apply') }}</el-button>
      <el-button @click="$router.back">{{ t('common.cancel') }}</el-button>
    </div>
  </el-card>
</template>

<script setup lang="ts">
import type { API } from '@autorecord/http-server'
import { computed, onMounted, reactive, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { isOffline, LARServerService } from '../../services/LARServerService'
import { ClientService } from '../../services/ClientService'
import { RecordService } from '../../services/RecordService'
import { useEffectInLifecycle } from '../../hooks'
import { InteractionService } from '../../services/InteractionService'
import { i18nOpts } from '../../i18n'

const clientAPI = ClientService.getClientAPI()
const isClient = clientAPI !== null
const version = clientAPI?.getVersion()
const router = useRouter()
const manager = ref<API.getManager.Resp>()
const managerDefault = ref<API.getManagerDefault.Resp>()
const settings = ref<API.getSettings.Resp>()
const danmakuStyle = computed(() => settings.value?.danmakuStyle)
// web 不直接依赖 @autorecord/shared，这里与 shared 里的 DanmakuBurnEncoders 保持一致
const danmakuBurnEncoders: NonNullable<API.getSettings.Resp['danmakuBurnEncoder']>[] = [
  'libx264',
  'h264_nvenc',
  'h264_qsv',
  'h264_amf',
]
const savePathRuleAlertVisible = ref(false)
const previewingSavePath = ref(false)
const savePathPreview = shallowRef<{ args: API.previewSavePath.Args; path: string | null }>()
const savePathPreviewArgs = computed<API.previewSavePath.Args>(() => ({
  savePathRule: manager.value?.savePathRule ?? '',
  autoRemoveSystemReservedChars: manager.value?.autoRemoveSystemReservedChars ?? true,
}))
const currentSavePathPreview = computed(() => {
  const preview = savePathPreview.value
  return preview?.args === savePathPreviewArgs.value ? preview : undefined
})
const noticeFormatAlertVisible = ref(false)
const checkingUpdate = ref(false)
type UpdateStatus = Awaited<ReturnType<NonNullable<typeof clientAPI>['getUpdateStatus']>>
const updateStatus = shallowRef<UpdateStatus>({ state: 'idle' })

// Provider 鉴权相关状态
const providers = ref<API.getProviders.Resp>()
const providerAuthStatuses = reactive<Record<string, API.getProviderAuth.Resp>>({})
const providerAuthInputs = reactive<Record<string, Record<string, string>>>({})
const authOperating = reactive<Record<string, boolean>>({})
const authLoggingIn = reactive<Record<string, boolean>>({})

const providersWithAuth = computed(() => {
  return (providers.value ?? []).filter((p) => p.authFields && p.authFields.length > 0)
})

// 这里的实现方式是为了让设置页面内部可以预览语言更改后的效果
const { locale: appLocale } = useI18n()
const { t, locale: innerLocale } = useI18n({ ...i18nOpts, locale: appLocale.value })

const updateStatusText = computed(() => {
  const status = updateStatus.value
  switch (status.state) {
    case 'idle':
      return ''
    case 'available':
      return t('settings.update_available', { version: status.version })
    case 'downloading':
      return status.percent === null
        ? t('settings.update_downloading', { version: status.version })
        : t('settings.update_progress', { version: status.version, percent: status.percent })
    case 'downloaded':
      return t('settings.update_downloaded', { version: status.version })
  }
})

useEffectInLifecycle(() => {
  return InteractionService.onEscapeWhenBody(() => router.back())
})

useEffectInLifecycle(() => {
  if (typeof clientAPI?.getUpdateStatus !== 'function' || typeof clientAPI.onUpdateStatusChange !== 'function') {
    return () => {}
  }

  let active = true
  let receivedUpdate = false
  const unsubscribe = clientAPI.onUpdateStatusChange((status) => {
    receivedUpdate = true
    updateStatus.value = status
  })
  void clientAPI
    .getUpdateStatus()
    .then((status) => {
      if (active && !receivedUpdate) updateStatus.value = status
    })
    .catch(console.error)

  return () => {
    active = false
    unsubscribe()
  }
})

onMounted(async () => {
  if (isOffline) {
    // 离线只初始化空表单，不保存到服务端。
    manager.value = {}
    settings.value = { notExitOnAllWindowsClosed: false, noticeOnRecordStart: false, danmakuStyle: {} }
    return
  }
  manager.value = await LARServerService.getManager({})
  managerDefault.value = await LARServerService.getManagerDefault({})
  settings.value = await LARServerService.getSettings({})
  settings.value.danmakuBurnEncoder ??= 'libx264'
  settings.value.danmakuStyle ??= {}

  // 加载 Provider 鉴权信息
  providers.value = await LARServerService.getProviders()
  // 先同步初始化所有 inputs，避免后续 await 让出控制权时模板访问到未初始化的对象
  for (const provider of providersWithAuth.value) {
    providerAuthInputs[provider.id] = {}
    for (const field of provider.authFields!) {
      providerAuthInputs[provider.id][field.key] = ''
    }
  }
  for (const provider of providersWithAuth.value) {
    try {
      providerAuthStatuses[provider.id] = await LARServerService.getProviderAuth({ id: provider.id })
    } catch {
      providerAuthStatuses[provider.id] = { isAuthenticated: false }
    }
  }
})

const previewSavePath = async () => {
  const args = savePathPreviewArgs.value
  previewingSavePath.value = true
  savePathPreview.value = undefined
  try {
    const path = await LARServerService.previewSavePath(args)
    savePathPreview.value = { args, path }
  } catch {
    savePathPreview.value = { args, path: null }
  } finally {
    previewingSavePath.value = false
  }
}

/** 拆分保存路径规则：目录前缀为第一个含变量的路径段之前的部分，没有变量时则只保留文件名 */
const splitSavePathRule = (rule: string) => {
  const varIndex = rule.indexOf('{')
  const end = varIndex === -1 ? rule.length : varIndex
  const sepIndex = Math.max(rule.lastIndexOf('/', end), rule.lastIndexOf('\\', end))
  return { dir: rule.slice(0, Math.max(sepIndex, 0)), template: rule.slice(sepIndex + 1) }
}

const selectSaveDirectory = async () => {
  const clientAPI = ClientService.getClientAPI()
  if (!clientAPI || !manager.value) return

  const { dir, template } = splitSavePathRule(manager.value.savePathRule ?? '')
  const selected = await clientAPI.selectDirectory({
    title: t('settings.select_save_dir'),
    defaultPath: dir || undefined,
  })
  if (!selected) return

  const sep = selected.includes('\\') ? '\\' : '/'
  manager.value.savePathRule = selected.replace(/[\\/]+$/, '') + sep + template
}

const checkForUpdates = async () => {
  if (!clientAPI) return

  checkingUpdate.value = true
  try {
    await clientAPI.checkForUpdates()
  } finally {
    checkingUpdate.value = false
  }
}

const saveProviderAuth = async (providerId: string) => {
  authOperating[providerId] = true
  try {
    const config = providerAuthInputs[providerId]
    const status = await LARServerService.setProviderAuth({ id: providerId, config })
    providerAuthStatuses[providerId] = status
  } finally {
    authOperating[providerId] = false
  }
}

const browserLogin = async (providerId: string) => {
  authLoggingIn[providerId] = true
  try {
    const result = await LARServerService.performProviderLogin({ id: providerId })
    providerAuthStatuses[providerId] = result.status
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    providerAuthStatuses[providerId] = { isAuthenticated: false, description: msg }
  } finally {
    authLoggingIn[providerId] = false
  }
}

const clearProviderAuth = async (providerId: string) => {
  authOperating[providerId] = true
  try {
    await LARServerService.clearProviderAuth({ id: providerId })
    providerAuthStatuses[providerId] = { isAuthenticated: false }
    // 清空输入框
    for (const key of Object.keys(providerAuthInputs[providerId])) {
      providerAuthInputs[providerId][key] = ''
    }
  } finally {
    authOperating[providerId] = false
  }
}

const apply = async () => {
  if (!manager.value) return
  await LARServerService.updateManager(manager.value)
  router.back()

  if (!settings.value) return
  settings.value.locale = innerLocale.value
  settings.value.danmakuStyle = cleanDanmakuStyle(settings.value.danmakuStyle)
  const newSettings = await LARServerService.setSettings(settings.value)
  // TODO: 前端目前只有 RecordService 用到了 settings，为了降低开发复杂度，这里先直接赋值
  RecordService.noticeOnRecordStart = newSettings.noticeOnRecordStart
  RecordService.noticeFormat = newSettings.noticeFormat ?? ''
  appLocale.value = newSettings.locale ?? navigator.language
}

const reset = async () => {
  manager.value = { ...managerDefault.value }
}

/** 去掉留空的项（v-model.number 在输入框为空时会得到空字符串），让服务端使用默认值 */
function cleanDanmakuStyle(style: API.getSettings.Resp['danmakuStyle']) {
  if (style == null) return style
  return Object.fromEntries(Object.entries(style).filter(([, value]) => value != null && value !== '')) as typeof style
}

const isChanged = computed(() => JSON.stringify(manager.value) !== JSON.stringify(managerDefault.value))
</script>
