import { expect, test } from '@playwright/test'
import { client, createMeetingType, listMeetingTypes } from '@call-calendar/api'
import { BACKEND_URL, FIXED_NOW } from '../../../e2e/fixed-clock.ts'

// Независимая браузерная проверка PR: запись Встречи с темой и без темы.
// Запускается отдельным заданием CI без ключа модели; результат, head SHA
// и трейс Playwright выкладываются артефактом Actions. Моков API нет:
// браузер общается с настоящим сервером через прокси vite preview.

const seedType = { title: 'Консультация', description: 'Разбор задачи', durationMinutes: 30 }

// Каталогу нужен один Тип встречи — создаём его настоящим API до сценариев.
test.beforeAll(async () => {
  client.setConfig({ baseUrl: BACKEND_URL })

  const { data } = await listMeetingTypes()
  if (!data?.some((type) => type.title === seedType.title)) {
    await createMeetingType({ body: seedType, throwOnError: true })
  }
})

test('Гость записывается с темой: тема видна на подтверждении и у Владельца', async ({ page }) => {
  await page.clock.install({ time: new Date(FIXED_NOW) })
  await page.goto('/booking')

  const chip = page.getByRole('button', { name: 'Консультация · 30 мин' })
  await expect(chip).toBeVisible()
  await chip.click()

  await page.getByRole('button', { name: 'Следующий день' }).click()
  await expect(page.getByText('ср, 16 дек.')).toBeVisible()

  await page.getByRole('button', { name: '09:30' }).click()
  await page.getByRole('button', { name: 'Записаться' }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Имя').fill('Мария')
  await dialog.getByLabel('Email').fill('maria@example.com')
  await dialog.getByLabel('Тема').fill('Разбор типов TypeScript')
  await dialog.getByRole('button', { name: 'Записаться' }).click()

  // Подтверждение Гостю: тема рядом с остальными данными записи.
  await expect(page.getByRole('heading', { name: 'Вы записаны!' })).toBeVisible()
  await expect(page.getByText('Разбор типов TypeScript')).toBeVisible()

  // Список Владельца: тема рядом с записью о предстоящей Встрече.
  await page.goto('/owner')
  await expect(page.getByText('Разбор типов TypeScript')).toBeVisible()
})

test('Гость записывается без темы: «Без темы» на подтверждении и у Владельца', async ({ page }) => {
  await page.clock.install({ time: new Date(FIXED_NOW) })
  await page.goto('/booking')

  await page.getByRole('button', { name: 'Консультация · 30 мин' }).click()
  await page.getByRole('button', { name: 'Следующий день' }).click()
  await expect(page.getByText('ср, 16 дек.')).toBeVisible()

  // Слот после первой Встречи: подряд допустимо правилами бронирования.
  await page.getByRole('button', { name: '10:00' }).click()
  await page.getByRole('button', { name: 'Записаться' }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Имя').fill('Иван')
  await dialog.getByLabel('Email').fill('ivan@example.com')
  // Поле «Тема» не заполняем — запись без темы остаётся обычным сценарием.
  await dialog.getByRole('button', { name: 'Записаться' }).click()

  await expect(page.getByRole('heading', { name: 'Вы записаны!' })).toBeVisible()
  await expect(page.getByText('Без темы').first()).toBeVisible()

  await page.goto('/owner')
  await expect(page.getByText('Без темы').first()).toBeVisible()
})
