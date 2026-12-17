import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  client,
  createMeetingType,
  listMeetingTypes,
  listMeetings,
  type Meeting,
  type MeetingType,
} from '@call-calendar/api'
import { dayInfoFromIso, intervalLabel, isoMinutes } from './booking/time'

client.setConfig({ baseUrl: window.location.origin })

export default function OwnerPage() {
  const [types, setTypes] = useState<MeetingType[]>([])
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [duration, setDuration] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    listMeetingTypes({ throwOnError: true })
      .then(({ data }) => {
        if (!cancelled) setTypes(data)
      })
      .catch((err: Error) => {
        if (!cancelled) setLoadError(err.message)
      })
    listMeetings({ throwOnError: true })
      .then(({ data }) => {
        if (!cancelled) setMeetings(data)
      })
      .catch((err: Error) => {
        if (!cancelled) setLoadError(err.message)
      })

    return () => {
      cancelled = true
    }
  }, [])

  function refreshTypes() {
    listMeetingTypes({ throwOnError: true })
      .then(({ data }) => setTypes(data))
      .catch((err: Error) => setLoadError(err.message))
  }

  function validate(title: string, description: string, minutes: number) {
    if (title.length === 0) return 'Название не может быть пустым'
    if (title.length > 100) return 'Название не длиннее 100 символов'
    if (description.length > 500) return 'Описание не длиннее 500 символов'
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 540) {
      return 'Длительность — целое число минут от 5 до 540'
    }
    return null
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedTitle = title.trim()
    const trimmedDescription = description.trim()
    const minutes = Number.parseInt(duration, 10)

    const clientError = validate(trimmedTitle, trimmedDescription, minutes)
    if (clientError) {
      setFormError(clientError)
      return
    }

    const body = {
      title: trimmedTitle,
      ...(trimmedDescription ? { description: trimmedDescription } : {}),
      durationMinutes: minutes,
    }
    const { data, error } = await createMeetingType({ body })
    if (error) {
      setFormError(error.message)
      return
    }
    if (data) {
      setFormError(null)
      setTitle('')
      setDescription('')
      setDuration('')
      refreshTypes()
    }
  }

  return (
    <main className="container">
      <h1>Страница Владельца</h1>
      <Link to="/">На главную</Link>
      {loadError ? <p className="owner-error">{loadError}</p> : null}
      <section>
        <h2>Новый Тип встречи</h2>
        <form className="owner-form" onSubmit={handleSubmit}>
          <label>
            Название
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Описание
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label>
            Длительность в минутах
            <input
              type="number"
              value={duration}
              onChange={(event) => setDuration(event.target.value)}
            />
          </label>
          <button type="submit">Создать</button>
          {formError ? <p className="form-error">{formError}</p> : null}
        </form>
      </section>
      <section>
        <h2>Типы встреч</h2>
        <ul>
          {types.map((type) => (
            <li key={type.id}>
              <h3>{type.title}</h3>
              <p>{type.durationMinutes} мин</p>
              {type.description ? <p>{type.description}</p> : null}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Предстоящие Встречи</h2>
        <ul>
          {meetings.map((meeting) => (
            <li key={meeting.id}>
              <h3>{meeting.meetingType.title}</h3>
              <p>
                {/* Интервал в формате Гостя (UTC): день недели, дата и время начала–конца. */}
                {dayInfoFromIso(meeting.start).weekday}, {dayInfoFromIso(meeting.start).label} ·{' '}
                {intervalLabel(isoMinutes(meeting.start), meeting.meetingType.durationMinutes)}
              </p>
              <p>
                {meeting.guestName}, {meeting.guestEmail}
              </p>
              <p>Тема: {meeting.topic ?? 'Без темы'}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
