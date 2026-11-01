import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // /api/* -> local stub API (api/app.py), used when VITE_DATA_SOURCE=http. Preview mirrors dev.
  server: { port: 5173, host: true, proxy: { '/api': { target: 'http://127.0.0.1:8787', rewrite: p => p.replace(/^\/api/, '') } } },
  preview: { proxy: { '/api': { target: 'http://127.0.0.1:8787', rewrite: p => p.replace(/^\/api/, '') } } },
})
