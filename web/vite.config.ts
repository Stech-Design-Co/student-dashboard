import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// No `host` here: the dev server answers this computer only. For a phone, see docs/dev.md.
export default defineConfig({
  plugins: [react()],
  // /api/* -> the local API (api/app.py), used when VITE_DATA_SOURCE=http. Preview mirrors dev. The Host header is
  // passed on as it came (no changeOrigin): the API compares it with the page's Origin.
  server: { port: 5173, fs: { allow: ['..'] }, /* the docs page is made from ../docs */ proxy: { '/api': { target: 'http://127.0.0.1:8787' } } },
  preview: { proxy: { '/api': { target: 'http://127.0.0.1:8787' } } },
})
