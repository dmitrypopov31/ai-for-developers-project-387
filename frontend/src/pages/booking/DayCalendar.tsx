import { isoMinutes, minutesToLabel, STEP, WORK_END, WORK_START } from './time'

interface DayCalendarProps {
  /** Свободные времена начала (ISO 8601 UTC) от Слотов бэкенда. */
  slots: string[]
  /** Длительность выбранного Типа встречи в минутах. */
  durationMinutes: number
  /** Выбранный Слот: ISO-метка начала или null. */
  selectedSlot: string | null
  onSelect: (slotIso: string) => void
}

// Дневной календарь рабочего времени 09:00–18:00 UTC с шагом 15 минут.
// Бэкенд отдаёт только свободные начала: ячейка без Слота занята (закрашена),
// а ячейка, куда длительность Типа не помещается до конца дня, приглушена.
// Выбранный Слот подсвечивает диапазон длиной в длительность Типа.
export default function DayCalendar({ slots, durationMinutes, selectedSlot, onSelect }: DayCalendarProps) {
  const freeIsoByMinutes = new Map<number, string>()
  for (const iso of slots) freeIsoByMinutes.set(isoMinutes(iso), iso)

  const selectedStart = selectedSlot === null ? null : isoMinutes(selectedSlot)

  const rows: number[] = []
  for (let t = WORK_START; t < WORK_END; t += STEP) rows.push(t)

  return (
    <div className="bk-grid">
      {rows.map((t) => {
        const freeIso = freeIsoByMinutes.get(t)
        const free = freeIso !== undefined
        const fits = t + durationMinutes <= WORK_END
        const state = free ? '' : fits ? 'bk-busy' : 'bk-dimmed'
        const selected =
          selectedStart !== null && t >= selectedStart && t < selectedStart + durationMinutes
        const className = ['bk-cell', state, selected ? 'bk-selected' : '']
          .filter(Boolean)
          .join(' ')

        return (
          <div key={t} className="bk-row">
            <span className="bk-time">{t % 60 === 0 ? minutesToLabel(t) : ''}</span>
            <button
              type="button"
              aria-label={minutesToLabel(t)}
              className={className}
              disabled={!free}
              onClick={() => {
                if (freeIso !== undefined) onSelect(freeIso)
              }}
            />
          </div>
        )
      })}
    </div>
  )
}
