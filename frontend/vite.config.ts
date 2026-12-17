import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
// Прокси /api к бэкенду. E2e дым поднимает бэкенд на отдельном порту
// и передаёт адрес через BACKEND_ORIGIN; по умолчанию — локальная разработка.
const backendOrigin = process.env.BACKEND_ORIGIN ?? 'http://localhost:8080'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': backendOrigin,
    },
  },
  preview: {
    proxy: {
      '/api': backendOrigin,
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
