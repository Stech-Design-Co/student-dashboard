import type { Theme } from 'vitepress'
import Default from 'vitepress/theme'
import '@fontsource-variable/geist-mono/wght.css'
import './blueprint.css'
import ConnectBox from './ConnectBox.vue'

export default { extends: Default, enhanceApp: ({ app }) => { app.component('ConnectBox', ConnectBox) } } satisfies Theme
