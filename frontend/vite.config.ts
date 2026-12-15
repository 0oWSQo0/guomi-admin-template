import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { mockApiPlugin } from './mock/vite-plugin.ts'

const apiProxy = process.env.GM_API_PROXY

export default defineConfig({
  plugins: [react(), tailwindcss(), mockApiPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: apiProxy
      ? {
          '/api': { target: apiProxy, changeOrigin: true },
          '/install': { target: apiProxy, changeOrigin: true },
          '/healthz': { target: apiProxy, changeOrigin: true },
        }
      : undefined,
  },
  preview: {
    proxy: apiProxy
      ? {
          '/api': { target: apiProxy, changeOrigin: true },
          '/install': { target: apiProxy, changeOrigin: true },
          '/healthz': { target: apiProxy, changeOrigin: true },
        }
      : undefined,
  },
  build: {
    target: 'chrome120',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
  },
})
