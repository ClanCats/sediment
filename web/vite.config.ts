import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

// sediment serves the built UI at / and its files under /assets; `npm run dev` proxies the API,
// OAuth and MCP to a running sediment: SEDIMENT_URL=http://127.0.0.1:3290 npm run dev
const app = process.env.SEDIMENT_URL ?? 'http://127.0.0.1:3290'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 800,
  },
  server: {
    proxy: {
      '/v1': { target: app, changeOrigin: false },
      '/auth/connect': { target: app, changeOrigin: false },
      '/oauth/requests': { target: app, changeOrigin: false },
      '/oauth/grants': { target: app, changeOrigin: false },
    },
  },
})
