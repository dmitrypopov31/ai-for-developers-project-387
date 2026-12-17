import { expect, test } from '@playwright/test'
import { client, createMeetingType, listMeetingTypes, listMeetings } from '@call-calendar/api'
import { BACKEND_URL, FIXED_NOW } from '../fixed-clock.ts'

// Единственный сценарий e2e-дымa: Гость проходит поток записи целиком
// против реального бэкенда и собранного фронтенда. Моков API нет —
// браузер общается с настоящим сервером через прокси vite preview.

const seedType = { title: 'Консультация', description: 'Разбор задачи', durationMinutes: 30 }
const guest = { name: 'Мария', email: 'maria@example.com' }

// Каталогу нужен один Тип встречи — создаём его настоящим API до сценария.
// Идемпотентно: при повторном использовании уже поднятого сервера не дублируем.
test.beforeAll(async () => {
  client.setConfig({ baseUrl: BACKEND_URL })

  const { data } = await listMeetingTypes()
  if (!data?.some((type) => type.title === seedType.title)) {
    await createMeetingType({ body: seedType, throwOnError: true })
  }
})

test('Гость выбирает Тип, день и Слот и видит подтверждение записи', async ({ page }) => {
  // Часы браузера фиксированы тем же «сейчас», что и на сервере, —
  // окно 14 дней и Слоты детерминированы.
  await page.clock.install({ time: new Date(FIXED_NOW) })
  await page.goto('/booking')

  // Каталог типов встреч: выбираем Тип.
  const chip = page.getByRole('button', { name: 'Консультация · 30 мин' })
  await expect(chip).toBeVisible()
  await chip.click()

  // Дневной календарь: окно начинается с завтра; переходим на послезавтра.
  await expect(page.getByText('вт, 15 дек.')).toBeVisible()
  await page.getByRole('button', { name: 'Следующий день' }).click()
  await expect(page.getByText('ср, 16 дек.')).toBeVisible()

  // Свободный Слот: 09:30 — длительность Типа помещается в рабочий день.
  await page.getByRole('button', { name: '09:30' }).click()
  await expect(page.getByText('09:30–10:00')).toBeVisible()
  await page.getByRole('button', { name: 'Записаться' }).click()

  // Модальное окно: имя и email, подтверждение записи.
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('ср, 16 дек. · 09:30–10:00')).toBeVisible()
  await dialog.getByLabel('Имя').fill(guest.name)
  await dialog.getByLabel('Email').fill(guest.email)
  await dialog.getByRole('button', { name: 'Записаться' }).click()

  // Подтверждение на экране: Тип, день, интервал и данные Гостя.
  await expect(page.getByRole('heading', { name: 'Вы записаны!' })).toBeVisible()
  await expect(page.getByText('Консультация · ср, 16 дек. · 09:30–10:00')).toBeVisible()
  await expect(page.getByText(`${guest.name} · ${guest.email}`)).toBeVisible()

  // Встреча дошла до настоящего хранилища — проверяем через реальный API.
  const { data: meetings } = await listMeetings()
  expect(
    meetings?.some(
      (meeting) =>
        meeting.guestName === guest.name &&
        meeting.guestEmail === guest.email &&
        meeting.start === '2026-12-16T09:30:00.000Z' &&
        meeting.end === '2026-12-16T10:00:00.000Z',
    ),
  ).toBe(true)
})
