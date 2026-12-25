<template>
  <template v-if="client && status.state !== 'idle'">
    <el-button type="primary" plain round @click="visible = true">
      <span aria-hidden="true" class="mr-1">↑</span>
      {{ status.state === 'downloaded' ? t('settings.update_install') : label }}
    </el-button>
    <el-dialog v-model="visible" append-to-body width="min(420px, 90vw)" :title="label">
      <p>{{ t('settings.update_current', { version: client.getVersion() }) }}</p>
      <el-progress
        v-if="status.state === 'downloading'"
        class="mt-4"
        :aria-label="label"
        :indeterminate="status.percent === null"
        :show-text="status.percent !== null"
        :percentage="status.percent ?? 100"
      />
      <template #footer>
        <el-button v-if="status.state === 'available'" type="primary" @click="client.startUpdateDownload()">
          {{ status.externalUrl ? t('settings.update_external') : t('settings.update_download') }}
        </el-button>
        <el-button v-else-if="status.state === 'downloaded'" type="primary" @click="client.confirmUpdateInstall()">
          {{ t('settings.update_install') }}
        </el-button>
      </template>
    </el-dialog>
  </template>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ClientUpdateStatus } from '@autorecord/shared'
import { ClientService } from '../../services/ClientService'

const { t } = useI18n()
const client = ClientService.getClientAPI()
const visible = ref(false)
const status = shallowRef<ClientUpdateStatus>({ state: 'idle' })
const label = computed(() => {
  const update = status.value
  switch (update.state) {
    case 'available':
      return t('settings.update_available', { version: update.version })
    case 'downloaded':
      return t('settings.update_downloaded', { version: update.version })
    case 'downloading':
      return update.percent === null
        ? t('settings.update_downloading', { version: update.version })
        : t('settings.update_progress', { version: update.version, percent: update.percent })
    default:
      return ''
  }
})

if (client) {
  let received = false
  const unsubscribe = client.onUpdateStatusChange((next) => {
    received = true
    status.value = next
    if (next.state === 'idle') visible.value = false
  })
  onUnmounted(unsubscribe)
  void client.getUpdateStatus().then((initial) => {
    if (!received) status.value = initial
  })
}
</script>
