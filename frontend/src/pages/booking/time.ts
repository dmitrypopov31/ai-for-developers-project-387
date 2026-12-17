// Чистые помощники времени Страницы записи: рабочее время в UTC, окно записи
// и преобразования между ISO-метками Слотов и минутами от полуночи UTC.
export interface DayInfo {
  iso: string
  weekday: string
  label: string
}

export const WINDOW_DAYS = 14
export const WORK_START = 9 * 60
export const WORK_END = 18 * 60
export const STEP = 15

function dayInfo(date: Date): DayInfo {
  return {
    iso: date.toISOString().slice(0, 10),
    weekday: date.toLocaleDateString('ru-RU', { weekday: 'short', timeZone: 'UTC' }),
    label: date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
  }
}

// Окно записи: 14 дней начиная с завтрашнего (UTC).
export function dayWindow(now: Date = new Date()): DayInfo[] {
  const days: DayInfo[] = []
  for (let i = 1; i <= WINDOW_DAYS; i++) {
    const date = new Date(now.getTime())
    date.setUTCDate(date.getUTCDate() + i)
    days.push(dayInfo(date))
  }
  return days
}

export function minutesToLabel(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0')
  const m = String(minutes % 60).padStart(2, '0')
  return `${h}:${m}`
}

export function intervalLabel(startMinutes: number, durationMinutes: number): string {
  return `${minutesToLabel(startMinutes)}–${minutesToLabel(startMinutes + durationMinutes)}`
}

// Минуты от полуночи UTC из полной ISO 8601 UTC-метки.
export function isoMinutes(iso: string): number {
  return Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16))
}

// День (дата недели и календарная подпись) из полной ISO 8601 UTC-метки.
export function dayInfoFromIso(iso: string): DayInfo {
  return dayInfo(new Date(iso))
}
