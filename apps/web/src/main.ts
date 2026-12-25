import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import App from './App.vue'
import { createRouter } from './router'
import { initStore } from './store'
import { isOffline } from './services/LARServerService'
import { RecordService } from './services/RecordService'
import { InteractionService } from './services/InteractionService'
import { i18n } from './i18n'
import './style.css'

// TODO: 先简单点，不做初始化的 loading 之类的，出问题顶多 B/S 模式下的通知出问题
if (!isOffline) void RecordService.init()
InteractionService.blurSomeElementOnPressEscape = true

const app = createApp(App)
initStore(app)
app.use(i18n)
app.use(ElementPlus)
app.use(createRouter())
app.mount('#app')
