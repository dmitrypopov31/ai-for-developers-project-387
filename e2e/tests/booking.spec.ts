import { expect, test } from '@playwright/test'
import { client, createMeetingType, listMeetingTypes, listMeetings } from '@call-calendar/api'
import { BACKEND_URL, FIXED_NOW } from '../fixed-clock.ts'

// Сквозные сценарии: Гость проходит поток записи целиком
// против реального бэкенда и собранного фронтенда. Моков API нет —
// браузер общается с настоящим сервером через прокси vite preview.

const seedType = { title: 'Консультация', description: 'Разбор задачи', durationMinutes: 30 }

// Каталогу нужен один Тип встречи — создаём его настоящим API до сценария.
// Идемпотентно: при повторном использовании уже поднятого сервера не дублируем.
test.beforeAll(async () => {
  client.setConfig({ baseUrl: BACKEND_URL })

  const { data } = await listMeetingTypes()
  if (!data?.some((type) => type.title === seedType.title)) {
    await createMeetingType({ body: seedType, throwOnError: true })
  }
})

test('Гость записывает Встречу с темой и видит её на подтверждении и в списке Владельца', async ({
  page,
}) => {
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

  // Модальное окно: имя, email и тема, подтверждение записи.
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('ср, 16 дек. · 09:30–10:00')).toBeVisible()
  await dialog.getByLabel('Имя').fill('Мария')
  await dialog.getByLabel('Email').fill('maria@example.com')
  await dialog.getByLabel('Тема').fill('Обсудить задачу')
  await dialog.getByRole('button', { name: 'Записаться' }).click()

  // Подтверждение на экране: Тип, день, интервал, тема и данные Гостя.
  await expect(page.getByRole('heading', { name: 'Вы записаны!' })).toBeVisible()
  await expect(page.getByText('Консультация · ср, 16 дек. · 09:30–10:00')).toBeVisible()
  await expect(page.getByText('Тема: Обсудить задачу')).toBeVisible()
  await expect(page.getByText('Мария · maria@example.com')).toBeVisible()

  // Встреча дошла до настоящего хранилища — проверяем через реальный API.
  const { data: meetings } = await listMeetings()
  expect(
    meetings?.some(
      (meeting) =>
        meeting.guestName === 'Мария' &&
        meeting.guestEmail === 'maria@example.com' &&
        meeting.start === '2026-12-16T09:30:00.000Z' &&
        meeting.end === '2026-12-16T10:00:00.000Z' &&
        meeting.topic === 'Обсудить задачу',
    ),
  ).toBe(true)
})

test('Гость записывает Встречу без темы и видит «Без темы» на подтверждении', async ({ page }) => {
  await page.clock.install({ time: new Date(FIXED_NOW) })
  await page.goto('/booking')

  await page.getByRole('button', { name: 'Консультация · 30 мин' }).click()
  await expect(page.getByText('вт, 15 дек.')).toBeVisible()

  // Другой свободный Слот на завтра — не пересекается со сценарием с темой.
  await page.getByRole('button', { name: '10:00' }).click()
  await expect(page.getByText('10:00–10:30')).toBeVisible()
  await page.getByRole('button', { name: 'Записаться' }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Имя').fill('Пётр')
  await dialog.getByLabel('Email').fill('petr@example.com')
  // Поле «Тема» не заполняем: запись без темы должна быть доступна.
  await expect(dialog.getByLabel('Тема')).toHaveValue('')
  await dialog.getByRole('button', { name: 'Записаться' }).click()

  await expect(page.getByRole('heading', { name: 'Вы записаны!' })).toBeVisible()
  await expect(page.getByText('Тема: Без темы')).toBeVisible()
  await expect(page.getByText('Пётр · petr@example.com')).toBeVisible()

  const { data: meetings } = await listMeetings()
  const created = meetings?.find(
    (meeting) =>
      meeting.guestName === 'Пётр' &&
      meeting.guestEmail === 'petr@example.com' &&
      meeting.start === '2026-12-15T10:00:00.000Z',
  )
  expect(created?.topic).toBeNull()
})
