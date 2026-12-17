import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import HomePage from './HomePage'

vi.mock('@call-calendar/api', () => ({
  client: { setConfig: vi.fn() },
  health: vi.fn().mockResolvedValue({ data: { status: 'ok' } }),
}))

describe('Главная страница', () => {
  it('рассказывает о сервисе и ведёт на страницу записи', async () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Календарь звонков' }),
    ).toBeTruthy()
    expect(
      screen.getByText('Запишитесь на звонок в удобное время — без регистрации'),
    ).toBeTruthy()

    const bookingLink = screen.getByRole('link', { name: 'Записаться на звонок' })
    expect(bookingLink.getAttribute('href')).toBe('/booking')

    const ownerLink = screen.getByRole('link', { name: 'Страница Владельца' })
    expect(ownerLink.getAttribute('href')).toBe('/owner')

    expect(await screen.findByText('API: ok')).toBeTruthy()
  })
})
