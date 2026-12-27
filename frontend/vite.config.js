import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      input: { patient: 'index.html', staff: 'staff/index.html' },
    },
  },
  server: {
    port: 18237,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:18137',
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
