import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { client, health, type HealthStatus } from '@call-calendar/api'

client.setConfig({ baseUrl: window.location.origin })

export default function HomePage() {
  const [status, setStatus] = useState<HealthStatus | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    health({ throwOnError: true })
      .then(({ data }) => {
        if (!cancelled) setStatus(data)
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const state = error ? 'error' : status ? 'ok' : 'loading'
  const text =
    error ?? (status ? `API: ${status.status}` : 'Проверяем состояние API…')

  return (
    <main className="container">
      <h1>Календарь звонков</h1>
      <p className="subtitle">
        Запишитесь на звонок в удобное время — без регистрации
      </p>
      <Link className="cta" to="/booking">
        Записаться на звонок
      </Link>
      <p>
        <Link to="/owner">Страница Владельца</Link>
      </p>
      <p className="health" data-state={state}>
        {text}
      </p>
    </main>
  )
}
