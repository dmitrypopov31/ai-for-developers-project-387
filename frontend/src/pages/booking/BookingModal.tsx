import { useState } from 'react'
import type { MeetingType } from '@call-calendar/api'
import { intervalLabel, isoMinutes, type DayInfo } from './time'

interface BookingModalProps {
  type: MeetingType
  day: DayInfo
  /** Выбранный Слот: ISO-метка начала. */
  slot: string
  onSubmit: (guestName: string, guestEmail: string) => void
  onCancel: () => void
}

// Модальное окно записи: сводка (Тип, день, интервал) и поля имени и email.
// Запись фиксируется только подтверждением здесь, не выбором Слота.
export default function BookingModal({ type, day, slot, onSubmit, onCancel }: BookingModalProps) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')

  return (
    <div className="bk-backdrop">
      <div className="bk-modal" role="dialog" aria-modal="true">
        <h2>Запись: {type.title}</h2>
        <p className="bk-summary">
          {day.weekday}, {day.label} · {intervalLabel(isoMinutes(slot), type.durationMinutes)}
        </p>
        <form
          className="bk-modal-form"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit(name, email)
          }}
        >
          <label>
            Имя
            <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </label>
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <div className="bk-modal-actions">
            <button type="submit" className="bk-primary" disabled={name === '' || email === ''}>
              Записаться
            </button>
            <button type="button" className="bk-ghost" onClick={onCancel}>
              Отмена
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
