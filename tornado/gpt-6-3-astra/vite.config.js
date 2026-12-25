import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  server: { watch: { ignored: ['**/qa/**'] } },
  build: { chunkSizeWarningLimit: 680 },
})
