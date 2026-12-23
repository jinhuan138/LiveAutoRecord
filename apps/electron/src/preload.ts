/**
 * 这个文件负责暴露 render 进程提供的接口给 web
 * https://electronjs.org/docs/latest/tutorial/tutorial-preload
 */
import { ClientAPI } from '@autorecord/shared'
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
}

contextBridge.exposeInMainWorld('clientAPI', clientAPI)
