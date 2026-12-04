import '@fontsource/pixelify-sans/latin-700.css'
import '@fontsource/bangers/latin-400.css'
import './assets/main.css'
import './assets/page.css'
import { PAGE } from './story/layout'

import { createApp } from 'vue'
import App from './App.vue'

document.documentElement.classList.toggle('layout-page', PAGE)

createApp(App).mount('#app')
