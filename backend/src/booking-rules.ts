// Канонические правила записи: рабочее время, шаг Слотов и окно.
// Единственный источник констант для вычисления Слотов (slots.ts)
// и проверки времени Встречи (server.ts).

export const MS_PER_MINUTE = 60_000
export const MS_PER_DAY = 24 * 60 * 60 * 1000

/** Рабочее время Владельца: ежедневно 09:00–18:00 UTC, в минутах от полуночи. */
export const WORK_DAY_START_MINUTES = 9 * 60
export const WORK_DAY_END_MINUTES = 18 * 60

/** Шаг Слотов: 15 минут. */
export const SLOT_STEP_MINUTES = 15

/** Окно записи: с завтрашнего дня до сегодня+14 включительно. */
export const BOOKING_WINDOW_DAYS = 14
