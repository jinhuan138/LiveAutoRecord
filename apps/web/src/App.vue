<template>
  <el-config-provider :locale="componentLocale">
    <div class="app-shell min-h-screen">
      <el-empty v-if="isOffline && $route.name === RouteNames.Player" description="连接后端后可播放录像" />
      <router-view v-else />
      <div
        v-if="isOffline"
        role="status"
        class="pointer-events-none fixed bottom-4 right-4 z-[2000] rounded-lg bg-slate-800 px-3 py-2 text-sm text-white shadow"
      >
        后端未连接 · 恢复后自动刷新
      </div>

      <el-dialog
        v-model="dataRecoveryDialogVisible"
        :title="$t('data_recovery.title')"
        width="min(640px, 92vw)"
        :close-on-click-modal="false"
        :close-on-press-escape="false"
        :show-close="false"
      >
        <div class="flex flex-col gap-4">
          <el-alert
            v-for="(notice, idx) in dataRecoveryNotices"
            :key="idx"
            :type="notice.status === 'restored' ? 'warning' : 'error'"
            :closable="false"
          >
            <div>{{ getNoticeText(notice) }}</div>
            <div v-if="notice.corruptedPath" class="mt-1 text-sm break-all">
              {{ $t('data_recovery.corrupted_kept', { path: notice.corruptedPath }) }}
            </div>
          </el-alert>
        </div>
        <template #footer>
          <el-button type="primary" @click="confirmDataRecoveryNotices">{{ $t('common.confirm') }}</el-button>
        </template>
      </el-dialog>
    </div>
  </el-config-provider>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import en from 'element-plus/es/locale/lang/en'
import ru from 'element-plus/es/locale/lang/ru'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { useI18n } from 'vue-i18n'
import type { API } from '@autorecord/http-server'
import { RouteNames } from './router'
import { ClientService } from './services/ClientService'
import { isOffline, LARServerService } from './services/LARServerService'
import { useDateFNS } from './i18n'

type DataRecoveryNotice = API.getDataRecoveryNotices.Resp[number]

const { locale, t } = useI18n()
const locales = { en, ru, zh: zhCn }
const componentLocale = computed(() => locales[locale.value.split('-')[0] as keyof typeof locales] ?? en)
const { format } = useDateFNS()

const dataRecoveryNotices = ref<DataRecoveryNotice[]>([])
const dataRecoveryDialogVisible = ref(false)

function getNoticeText(notice: DataRecoveryNotice) {
  const file = t(notice.file === 'database' ? 'data_recovery.file_database' : 'data_recovery.file_manager_config')
  if (notice.status === 'restored') {
    const time = notice.restoredFromTime != null ? format(notice.restoredFromTime, 'yyyy/MM/dd HH:mm:ss') : '/'
    return t('data_recovery.restored', { file, time })
  }
  return t('data_recovery.reset', { file })
}

async function confirmDataRecoveryNotices() {
  dataRecoveryDialogVisible.value = false
  await LARServerService.clearDataRecoveryNotices({})
}

onMounted(async () => {
  const clientAPI = ClientService.getClientAPI()
  if (clientAPI) {
    document.title = `LAR 直播自动录制 v${clientAPI.getVersion()}`
  }

  if (isOffline) return
  dataRecoveryNotices.value = await LARServerService.getDataRecoveryNotices({})
  dataRecoveryDialogVisible.value = dataRecoveryNotices.value.length > 0
})
</script>
