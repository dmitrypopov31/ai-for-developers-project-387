import { defineConfig, devices } from '@playwright/test'
import { BACKEND_URL, FIXED_NOW, FRONTEND_PORT, FRONTEND_URL } from './fixed-clock.ts'

// E2e дым: реальный бэкенд (e2e/server.ts, фиксированные часы, чистая временная база)
// и собранный фронтенд (vite preview с прокси /api). Кросс-браузерность не закладывается.
export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: FRONTEND_URL,
    ...devices['Desktop Chrome'],
  },
  webServer: [
    {
      command: 'node server.ts',
      url: `${BACKEND_URL}/api/health`,
      // Всегда поднимаем свои серверы: у каждого запуска своя чистая временная база,
      // сцена не зависит от осиротевших процессов прошлых прогонов.
      reuseExistingServer: false,
      env: { E2E_NOW: FIXED_NOW },
    },
    {
      command: `npm run preview --workspace @call-calendar/frontend -- --host 127.0.0.1 --port ${FRONTEND_PORT} --strictPort`,
      url: FRONTEND_URL,
      reuseExistingServer: false,
      env: { BACKEND_ORIGIN: BACKEND_URL },
    },
  ],
})
