import type { Meeting } from '@call-calendar/api'
import { dayInfoFromIso, intervalLabel, isoMinutes } from './time'

interface SuccessPanelProps {
  meeting: Meeting
  onAgain: () => void
}

// Панель успеха: подтверждение записи с деталями Встречи из ответа сервера.
export default function SuccessPanel({ meeting, onAgain }: SuccessPanelProps) {
  const day = dayInfoFromIso(meeting.start)

  return (
    <section className="bk-success">
      <h2>Вы записаны!</h2>
      <p>
        {meeting.meetingType.title} · {day.weekday}, {day.label} ·{' '}
        {intervalLabel(isoMinutes(meeting.start), meeting.meetingType.durationMinutes)}
      </p>
      <p>
        {meeting.guestName} · {meeting.guestEmail}
      </p>
      <p>Тема: {meeting.topic ?? 'Без темы'}</p>
      <button type="button" className="bk-primary" onClick={onAgain}>
        Записать ещё
      </button>
    </section>
  )
}
