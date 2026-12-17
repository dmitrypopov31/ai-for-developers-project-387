import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Meeting,
  MeetingType,
  ValidationError,
} from '@call-calendar/api'
import OwnerPage from './OwnerPage'

const mocks = vi.hoisted(() => ({
  createMeetingType: vi.fn(),
  listMeetingTypes: vi.fn(),
  listMeetings: vi.fn(),
}))

vi.mock('@call-calendar/api', () => ({
  client: { setConfig: vi.fn() },
  createMeetingType: mocks.createMeetingType,
  listMeetingTypes: mocks.listMeetingTypes,
  listMeetings: mocks.listMeetings,
}))

describe('Страница Владельца', () => {
  beforeEach(() => {
    mocks.listMeetingTypes.mockReset().mockResolvedValue({ data: [] })
    mocks.listMeetings.mockReset().mockResolvedValue({ data: [] })
    mocks.createMeetingType.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it('показывает список Типов встреч', async () => {
    const types: MeetingType[] = [
      {
        id: 1,
        title: 'Знакомство',
        description: 'Первый звонок',
        durationMinutes: 30,
      },
      {
        id: 2,
        title: 'Консультация',
        description: null,
        durationMinutes: 60,
      },
    ]
    mocks.listMeetingTypes.mockResolvedValue({ data: types })

    render(
      <MemoryRouter>
        <OwnerPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Знакомство')).toBeTruthy()
    expect(screen.getByText('Первый звонок')).toBeTruthy()
    expect(screen.getByText('30 мин')).toBeTruthy()
    expect(screen.getByText('Консультация')).toBeTruthy()
    expect(screen.getByText('60 мин')).toBeTruthy()
  })

  it('показывает предстоящие Встречи с Типом, интервалом и Гостем', async () => {
    const meetings: Meeting[] = [
      {
        id: 1,
        meetingType: { id: 1, title: 'Знакомство', durationMinutes: 30 },
        start: '2026-12-15T09:00:00Z',
        end: '2026-12-15T09:30:00Z',
        guestName: 'Иван',
        guestEmail: 'ivan@example.com',
        topic: 'Обсудить проект',
      },
      {
        id: 2,
        meetingType: { id: 2, title: 'Консультация', durationMinutes: 15 },
        start: '2026-12-15T10:00:00Z',
        end: '2026-12-15T10:15:00Z',
        guestName: 'Мария',
        guestEmail: 'maria@example.com',
        topic: null,
      },
    ]
    mocks.listMeetings.mockResolvedValue({ data: meetings })

    render(
      <MemoryRouter>
        <OwnerPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Знакомство')).toBeTruthy()
    // Интервал в формате Гостя: день недели, дата и время начала–конца (UTC).
    const first = screen.getByText('вт, 15 дек. · 09:00–09:30')
    const second = screen.getByText('вт, 15 дек. · 10:00–10:15')
    expect(first).toBeTruthy()
    expect(
      first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // Сырые ISO-метки на странице не показываются.
    expect(screen.queryByText(/2026-12-15T/)).toBeNull()
    expect(screen.getByText('Иван, ivan@example.com')).toBeTruthy()
    expect(screen.getByText('Мария, maria@example.com')).toBeTruthy()

    // Тема показывается рядом с записью; для Встречи без темы — «Без темы».
    expect(screen.getByText(/Обсудить проект/)).toBeTruthy()
    expect(screen.getByText(/Без темы/)).toBeTruthy()
  })

  it('создаёт Тип встречи через форму и обновляет список', async () => {
    const consultation: MeetingType = {
      id: 1,
      title: 'Консультация',
      description: null,
      durationMinutes: 60,
    }
    const created: MeetingType = {
      id: 2,
      title: 'Знакомство',
      description: 'Первый звонок',
      durationMinutes: 30,
    }
    mocks.listMeetingTypes
      .mockResolvedValueOnce({ data: [consultation] })
      .mockResolvedValueOnce({ data: [consultation, created] })
    mocks.createMeetingType.mockResolvedValue({ data: created })

    render(
      <MemoryRouter>
        <OwnerPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Консультация')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Название'), {
      target: { value: 'Знакомство' },
    })
    fireEvent.change(screen.getByLabelText('Описание'), {
      target: { value: 'Первый звонок' },
    })
    fireEvent.change(screen.getByLabelText('Длительность в минутах'), {
      target: { value: '30' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }))

    expect(await screen.findByText('Знакомство')).toBeTruthy()
    expect(screen.getByText('Первый звонок')).toBeTruthy()
    expect(mocks.createMeetingType).toHaveBeenCalledWith({
      body: {
        title: 'Знакомство',
        description: 'Первый звонок',
        durationMinutes: 30,
      },
    })
  })

  it('показывает сообщение сервера при ошибке 422 и не обновляет список', async () => {
    const validationError: ValidationError = {
      message: 'Название обязательно',
    }
    mocks.createMeetingType.mockResolvedValue({ error: validationError })

    render(
      <MemoryRouter>
        <OwnerPage />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('Название'), {
      target: { value: 'Знакомство' },
    })
    fireEvent.change(screen.getByLabelText('Длительность в минутах'), {
      target: { value: '30' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }))

    expect(await screen.findByText('Название обязательно')).toBeTruthy()
    expect(mocks.listMeetingTypes).toHaveBeenCalledTimes(1)
  })

  it('не отправляет форму с пустым названием', async () => {
    render(
      <MemoryRouter>
        <OwnerPage />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('Длительность в минутах'), {
      target: { value: '30' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }))

    expect(
      await screen.findByText('Название не может быть пустым'),
    ).toBeTruthy()
    expect(mocks.createMeetingType).not.toHaveBeenCalled()
  })

  it('не отправляет форму с некорректной длительностью', async () => {
    render(
      <MemoryRouter>
        <OwnerPage />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('Название'), {
      target: { value: 'Знакомство' },
    })
    fireEvent.change(screen.getByLabelText('Длительность в минутах'), {
      target: { value: '3' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }))

    expect(
      await screen.findByText('Длительность — целое число минут от 5 до 540'),
    ).toBeTruthy()
    expect(mocks.createMeetingType).not.toHaveBeenCalled()
  })
})
