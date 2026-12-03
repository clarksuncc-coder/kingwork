import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { kingworkLlmProxy } from './vite-llm-proxy'
import { kingworkMcpProxy } from './vite-mcp-proxy'
import { kingworkOauthProxy } from './vite-oauth-proxy'

export default defineConfig({
  plugins: [react(), kingworkLlmProxy(), kingworkMcpProxy(), kingworkOauthProxy()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
})
