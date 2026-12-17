import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createMeeting,
  listMeetingTypeSlots,
  listMeetingTypes,
  type MeetingType,
} from '@call-calendar/api'
import BookingPage from './BookingPage'

vi.mock('@call-calendar/api', () => ({
  client: { setConfig: vi.fn() },
  listMeetingTypes: vi.fn(),
  listMeetingTypeSlots: vi.fn(),
  createMeeting: vi.fn(),
}))

const catalog: MeetingType[] = [
  { id: 1, title: 'Знакомство', description: null, durationMinutes: 30 },
  { id: 2, title: 'Консультация', description: null, durationMinutes: 60 },
]

// Свободные времена начала (в минутах от полуночи UTC) по ключу «тип|дата».
// Сценарий на 2026-12-15: занято 09:00–09:30 и 10:30–17:00.
const freeStarts = new Map<string, number[]>()

function slotIso(date: string, minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0')
  const m = String(minutes % 60).padStart(2, '0')
  return `${date}T${h}:${m}:00.000Z`
}

function setDay(date: string, typeId: number, starts: number[]): void {
  freeStarts.set(`${typeId}|${date}`, starts)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  // «Сегодня» фиксировано: 2026-12-14, окно — с 2026-12-15 по 2026-12-28.
  vi.setSystemTime(new Date('2026-12-14T12:00:00.000Z'))

  setDay('2026-12-15', 1, [570, 585, 600, 1020, 1035, 1050])
  setDay('2026-12-15', 2, [570, 1020])
  setDay('2026-12-16', 1, [780])
  setDay('2026-12-16', 2, [600])

  vi.mocked(listMeetingTypes).mockResolvedValue({ data: catalog, error: undefined })
  vi.mocked(listMeetingTypeSlots).mockImplementation((options) => {
    const key = `${options.path.id}|${options.query.date}`
    const starts = freeStarts.get(key) ?? []
    return Promise.resolve({ data: { slots: starts.map((s) => slotIso(options.query.date, s)) }, error: undefined })
  })
  // «Сервер» в моке: подтверждение Встречи из тела запроса, end из длительности Типа.
  vi.mocked(createMeeting).mockImplementation(({ body }) => {
    const type = catalog.find((t) => t.id === body.meetingTypeId)
    if (type === undefined) throw new Error('неизвестный Тип встречи в моке')
    const end = new Date(Date.parse(body.start) + type.durationMinutes * 60_000).toISOString()
    return Promise.resolve({
      data: {
        id: 7,
        meetingType: {
          id: type.id,
          title: type.title,
          durationMinutes: type.durationMinutes,
        },
        start: body.start,
        end,
        guestName: body.guestName,
        guestEmail: body.guestEmail,
        topic: body.topic ?? null,
      },
      error: undefined,
    })
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Страница записи', () => {
  it('показывает Каталог типов и запрашивает Слоты первого Типа на завтра', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Страница записи' })).toBeTruthy()

    const first = await screen.findByRole('button', { name: 'Знакомство · 30 мин' })
    expect(first.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Консультация · 60 мин' }).getAttribute('aria-pressed')).toBe(
      'false',
    )

    expect(listMeetingTypes).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(listMeetingTypeSlots).toHaveBeenCalledWith({
        path: { id: 1 },
        query: { date: '2026-12-15' },
      })
    })
  })

  it('подсказывает заглянуть позже, когда Каталог пуст', async () => {
    vi.mocked(listMeetingTypes).mockResolvedValue({ data: [], error: undefined })

    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Пока нет типов встреч — загляните позже')).toBeTruthy()
    // Календарь не появляется: Тип не выбран, Слоты запрашивать не из чего.
    expect(screen.queryByRole('button', { name: 'Предыдущий день' })).toBeNull()
  })

  it('рисует сетку 15 минут: свободные ячейки кликабельны, занятые закрашены, не помещающиеся приглушены', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    // ждём, пока Слоты первого Типа применятся к сетке
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '10:00' }).hasAttribute('disabled')).toBe(false)
    })

    const free = screen.getByRole('button', { name: '10:00' })
    expect(free.className).not.toContain('bk-busy')
    expect(screen.getByRole('button', { name: '09:30' }).hasAttribute('disabled')).toBe(false)

    const busy = screen.getByRole('button', { name: '09:00' })
    expect(busy.hasAttribute('disabled')).toBe(true)
    expect(busy.className).toContain('bk-busy')

    const busyMiddle = screen.getByRole('button', { name: '10:15' })
    expect(busyMiddle.hasAttribute('disabled')).toBe(true)
    expect(busyMiddle.className).toContain('bk-busy')

    const dimmed = screen.getByRole('button', { name: '17:45' })
    expect(dimmed.hasAttribute('disabled')).toBe(true)
    expect(dimmed.className).toContain('bk-dimmed')

    // подписи часов видны на часовых отметках, не на четвертях
    expect(screen.getByText('10:00')).toBeTruthy()
    expect(screen.queryByText('10:15')).toBeNull()
  })

  it('перестраивает календарь при выборе другого Типа', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    await screen.findByRole('button', { name: '10:00' })

    fireEvent.click(screen.getByRole('button', { name: 'Консультация · 60 мин' }))

    expect(screen.getByRole('button', { name: 'Консультация · 60 мин' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Знакомство · 30 мин' }).getAttribute('aria-pressed')).toBe('false')

    await waitFor(() => {
      expect(listMeetingTypeSlots).toHaveBeenCalledWith({
        path: { id: 2 },
        query: { date: '2026-12-15' },
      })
    })

    // у 60-минутного Типа на этот день свободны только 09:30 и 17:00
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '09:30' }).hasAttribute('disabled')).toBe(false)
      const ten = screen.getByRole('button', { name: '10:00' })
      expect(ten.hasAttribute('disabled')).toBe(true)
      expect(ten.className).toContain('bk-busy')
    })
  })

  it('ходит по дням стрелками в пределах окна 14 дней', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    await screen.findByRole('button', { name: '10:00' })

    const prev = screen.getByRole('button', { name: 'Предыдущий день' })
    const next = screen.getByRole('button', { name: 'Следующий день' })

    // первый день окна — назад хода нет
    expect(prev.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('вт, 15 дек.')).toBeTruthy()

    fireEvent.click(next)
    await waitFor(() => {
      expect(listMeetingTypeSlots).toHaveBeenCalledWith({
        path: { id: 1 },
        query: { date: '2026-12-16' },
      })
    })
    expect(screen.getByText('ср, 16 дек.')).toBeTruthy()
    expect(prev.hasAttribute('disabled')).toBe(false)

    // на второй день у 30-минутного Типа свободен только 13:00
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '13:00' }).hasAttribute('disabled')).toBe(false)
      expect(screen.getByRole('button', { name: '10:00' }).hasAttribute('disabled')).toBe(true)
    })

    // доходим до последнего дня окна — вперёд хода нет
    for (let i = 0; i < 12; i++) {
      fireEvent.click(next)
    }
    await waitFor(() => {
      expect(listMeetingTypeSlots).toHaveBeenCalledWith({
        path: { id: 1 },
        query: { date: '2026-12-28' },
      })
    })
    expect(screen.getByText('пн, 28 дек.')).toBeTruthy()
    expect(next.hasAttribute('disabled')).toBe(true)
  })

  it('подсвечивает диапазон длительности Типа при выборе Слота и показывает интервал', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '09:30' }).hasAttribute('disabled')).toBe(false)
    })

    fireEvent.click(screen.getByRole('button', { name: '09:30' }))

    expect(screen.getByRole('button', { name: '09:30' }).className).toContain('bk-selected')
    expect(screen.getByRole('button', { name: '09:45' }).className).toContain('bk-selected')
    expect(screen.getByRole('button', { name: '10:00' }).className).not.toContain('bk-selected')

    expect(screen.getByText('09:30–10:00')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Записаться' })).toBeTruthy()
  })

  it('ведёт Гостя от Каталога до подтверждения записи', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    // Каталог: выбираем 60-минутную Консультацию
    await screen.findByRole('button', { name: 'Консультация · 60 мин' })
    fireEvent.click(screen.getByRole('button', { name: 'Консультация · 60 мин' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '09:30' }).hasAttribute('disabled')).toBe(false)
    })

    // День: стрелка на послезавтра
    fireEvent.click(screen.getByRole('button', { name: 'Следующий день' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '10:00' }).hasAttribute('disabled')).toBe(false)
    })

    // Слот: 10:00 — подсвечены все 60 минут диапазона
    fireEvent.click(screen.getByRole('button', { name: '10:00' }))
    expect(screen.getByRole('button', { name: '10:45' }).className).toContain('bk-selected')
    expect(screen.getByRole('button', { name: '11:00' }).className).not.toContain('bk-selected')
    expect(screen.getByText('10:00–11:00')).toBeTruthy()

    // Форма в модальном окне со сводкой
    fireEvent.click(screen.getByRole('button', { name: 'Записаться' }))

    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: 'Запись: Консультация' })).toBeTruthy()
    expect(screen.getByText('ср, 16 дек. · 10:00–11:00')).toBeTruthy()

    const submit = screen.getByRole('button', { name: 'Записаться' })
    expect(submit.hasAttribute('disabled')).toBe(true)

    // Тема необязательна: подпись и подсказка есть, добавлять её для отправки не нужно.
    const topic = screen.getByLabelText('Тема')
    expect(topic.getAttribute('maxlength')).toBe('200')
    expect(screen.getByText(/необязательн/i)).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Имя'), { target: { value: 'Мария' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maria@example.com' } })
    expect(submit.hasAttribute('disabled')).toBe(false)

    fireEvent.click(submit)

    await waitFor(() => {
      expect(createMeeting).toHaveBeenCalledWith({
        body: {
          meetingTypeId: 2,
          start: '2026-12-16T10:00:00.000Z',
          guestName: 'Мария',
          guestEmail: 'maria@example.com',
        },
      })
    })

    // Подтверждение: панель успеха с деталями Встречи и «Без темы».
    expect(await screen.findByRole('heading', { level: 2, name: 'Вы записаны!' })).toBeTruthy()
    expect(screen.getByText('Консультация · ср, 16 дек. · 10:00–11:00')).toBeTruthy()
    expect(screen.getByText('Мария · maria@example.com')).toBeTruthy()
    expect(screen.getByText(/Без темы/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Записать ещё' }))
    expect(screen.queryByRole('heading', { level: 2, name: 'Вы записаны!' })).toBeNull()
  })

  it('передаёт тему при записи и показывает её на экране подтверждения', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '10:00' }).hasAttribute('disabled')).toBe(false)
    })

    fireEvent.click(screen.getByRole('button', { name: '10:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Записаться' }))
    fireEvent.change(screen.getByLabelText('Имя'), { target: { value: 'Мария' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maria@example.com' } })
    fireEvent.change(screen.getByLabelText('Тема'), { target: { value: 'Обсудить договор' } })
    fireEvent.click(screen.getByRole('button', { name: 'Записаться' }))

    await waitFor(() => {
      expect(createMeeting).toHaveBeenCalledWith({
        body: {
          meetingTypeId: 1,
          start: '2026-12-15T10:00:00.000Z',
          guestName: 'Мария',
          guestEmail: 'maria@example.com',
          topic: 'Обсудить договор',
        },
      })
    })

    expect(await screen.findByRole('heading', { level: 2, name: 'Вы записаны!' })).toBeTruthy()
    expect(screen.getByText(/Обсудить договор/)).toBeTruthy()
    expect(screen.getByText('Знакомство · вт, 15 дек. · 10:00–10:30')).toBeTruthy()
    expect(screen.getByText('Мария · maria@example.com')).toBeTruthy()
  })

  it('не передаёт пустую или пробельную тему и показывает «Без темы»', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '10:00' }).hasAttribute('disabled')).toBe(false)
    })

    fireEvent.click(screen.getByRole('button', { name: '10:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Записаться' }))
    fireEvent.change(screen.getByLabelText('Имя'), { target: { value: 'Мария' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maria@example.com' } })
    fireEvent.change(screen.getByLabelText('Тема'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Записаться' }))

    await waitFor(() => {
      expect(createMeeting).toHaveBeenCalledWith({
        body: {
          meetingTypeId: 1,
          start: '2026-12-15T10:00:00.000Z',
          guestName: 'Мария',
          guestEmail: 'maria@example.com',
        },
      })
    })

    expect(await screen.findByRole('heading', { level: 2, name: 'Вы записаны!' })).toBeTruthy()
    expect(screen.getByText(/Без темы/)).toBeTruthy()
  })

  it('показывает сообщение 422 о некорректной теме и не показывает подтверждение', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '10:00' }).hasAttribute('disabled')).toBe(false)
    })

    vi.mocked(createMeeting).mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Тема встречи не должна превышать 200 символов' },
      response: new Response(null, { status: 422 }),
    })

    fireEvent.click(screen.getByRole('button', { name: '10:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Записаться' }))
    fireEvent.change(screen.getByLabelText('Имя'), { target: { value: 'Мария' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maria@example.com' } })
    fireEvent.change(screen.getByLabelText('Тема'), { target: { value: 'Тема' } })
    fireEvent.click(screen.getByRole('button', { name: 'Записаться' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Тема встречи не должна превышать 200 символов')).toBeTruthy()
    expect(screen.queryByRole('heading', { level: 2, name: 'Вы записаны!' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('при конфликте 409 показывает понятное сообщение и перерисовывает календарь', async () => {
    render(
      <MemoryRouter>
        <BookingPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '10:00' }).hasAttribute('disabled')).toBe(false)
    })

    // «Кто-то другой» занимает 10:00, пока Гость заполнял форму
    setDay('2026-12-15', 1, [570, 585, 1020, 1035, 1050])
    vi.mocked(createMeeting).mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Это время уже занято' },
      response: new Response(null, { status: 409 }),
    })

    fireEvent.click(screen.getByRole('button', { name: '10:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Записаться' }))
    fireEvent.change(screen.getByLabelText('Имя'), { target: { value: 'Мария' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maria@example.com' } })
    fireEvent.change(screen.getByLabelText('Тема'), { target: { value: 'Тема при конфликте' } })
    fireEvent.click(screen.getByRole('button', { name: 'Записаться' }))

    await waitFor(() => {
      expect(createMeeting).toHaveBeenCalledWith({
        body: {
          meetingTypeId: 1,
          start: '2026-12-15T10:00:00.000Z',
          guestName: 'Мария',
          guestEmail: 'maria@example.com',
          topic: 'Тема при конфликте',
        },
      })
    })

    // понятное сообщение о конфликте
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Это время уже занято. Выберите другой слот')).toBeTruthy()

    // модальное окно закрыто, выделение сброшено, подтверждения нет
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('10:00–10:30')).toBeNull()
    expect(screen.queryByRole('heading', { level: 2, name: 'Вы записаны!' })).toBeNull()

    // календарь перерисован: 10:00 теперь занят, 09:30 остался свободен
    await waitFor(() => {
      const ten = screen.getByRole('button', { name: '10:00' })
      expect(ten.hasAttribute('disabled')).toBe(true)
      expect(ten.className).toContain('bk-busy')
    })
    expect(screen.getByRole('button', { name: '09:30' }).hasAttribute('disabled')).toBe(false)

    // Слоты перезапрошены
    expect(listMeetingTypeSlots).toHaveBeenCalledTimes(2)
  })
})
