import { defineConfig, devices } from '@playwright/test'
import { BACKEND_URL, FIXED_NOW, FRONTEND_PORT, FRONTEND_URL } from '../../e2e/fixed-clock.ts'

// Независимая браузерная проверка PR: та же сцена, что в e2e-дымe
// (реальный бэкенд с фиксированными часами, собранный фронтенд),
// но запускается отдельным заданием CI без ключа модели и выкладывает
// артефакт с результатом, head SHA и трейсом.
export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  retries: 0,
  reporter: 'list',
  // Трейсы и скриншоты — прямо в каталог артефакта Actions.
  outputDir: '../../browser-check-out/test-results',
  use: {
    baseURL: FRONTEND_URL,
    ...devices['Desktop Chrome'],
    // Трейс и скриншоты попадают в артефакт при падении.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node server.ts',
      cwd: '../../e2e',
      url: `${BACKEND_URL}/api/health`,
      reuseExistingServer: false,
      env: { E2E_NOW: FIXED_NOW },
    },
    {
      command: `npm run preview --workspace @call-calendar/frontend -- --host 127.0.0.1 --port ${FRONTEND_PORT} --strictPort`,
      cwd: '../..',
      url: FRONTEND_URL,
      reuseExistingServer: false,
      env: { BACKEND_ORIGIN: BACKEND_URL },
    },
  ],
})
