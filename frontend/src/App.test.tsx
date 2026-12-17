import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from './App'

vi.mock('@call-calendar/api', () => ({
  client: { setConfig: vi.fn() },
  health: vi.fn().mockResolvedValue({ data: { status: 'ok' } }),
  listMeetingTypes: vi.fn().mockResolvedValue({ data: [] }),
  listMeetings: vi.fn().mockResolvedValue({ data: [] }),
  createMeetingType: vi.fn(),
}))

describe('Маршруты приложения', () => {
  it('с несуществующего пути ведут на главную страницу', () => {
    render(
      <MemoryRouter initialEntries={['/neizvestnyy-put']}>
        <AppRoutes />
      </MemoryRouter>,
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Календарь звонков' }),
    ).toBeTruthy()
  })

  it('маршрут /owner открывает страницу Владельца', () => {
    render(
      <MemoryRouter initialEntries={['/owner']}>
        <AppRoutes />
      </MemoryRouter>,
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Страница Владельца' }),
    ).toBeTruthy()
  })
})
