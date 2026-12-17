import Fastify, { type FastifyError, type FastifyInstance } from 'fastify'
import fastifyStatic from '@fastify/static'
import { existsSync, statSync } from 'node:fs'
import {
  BOOKING_WINDOW_DAYS,
  MS_PER_DAY,
  MS_PER_MINUTE,
  SLOT_STEP_MINUTES,
  WORK_DAY_END_MINUTES,
  WORK_DAY_START_MINUTES,
} from './booking-rules.ts'
import { computeFreeSlots, dayRange, isWithinBookingWindow, parseDateParam } from './slots.ts'
import { createSqliteStore, type MeetingTypeStore, type NewMeetingType } from './store.ts'

/** Часы: «сейчас». Подставляются тестами для детерминированности. */
export type Now = () => Date

/** Зависимости фабрики сервера: хранилище и часы. */
export interface ServerDeps {
  store: MeetingTypeStore
  now: Now
}

type ParsedInput = { ok: true; value: NewMeetingType } | { ok: false; message: string }

/** Валидация тела создания Типа встречи: название, описание, длительность. */
function parseMeetingTypeInput(body: unknown): ParsedInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, message: 'Тело запроса должно быть JSON-объектом' }
  }

  const { title, description, durationMinutes } = body as Record<string, unknown>

  if (typeof title !== 'string' || title.trim() === '') {
    return { ok: false, message: 'Название типа встречи должно быть непустой строкой' }
  }
  if (title.length > 100) {
    return { ok: false, message: 'Название типа встречи не должно превышать 100 символов' }
  }

  if (description !== undefined && description !== null) {
    if (typeof description !== 'string') {
      return { ok: false, message: 'Описание типа встречи должно быть строкой' }
    }
    if (description.length > 500) {
      return { ok: false, message: 'Описание типа встречи не должно превышать 500 символов' }
    }
  }

  if (typeof durationMinutes !== 'number' || !Number.isInteger(durationMinutes)) {
    return { ok: false, message: 'Длительность типа встречи должна быть целым числом минут' }
  }
  if (durationMinutes < 5 || durationMinutes > 540) {
    return { ok: false, message: 'Длительность типа встречи должна быть от 5 до 540 минут' }
  }

  return {
    ok: true,
    value: { title, description: typeof description === 'string' ? description : null, durationMinutes },
  }
}

type MeetingInput = {
  meetingTypeId: number
  start: string
  guestName: string
  guestEmail: string
  topic: string | null
}
type ParsedMeetingInput = { ok: true; value: MeetingInput } | { ok: false; message: string }

const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SLOT_STEP_MS = SLOT_STEP_MINUTES * MS_PER_MINUTE
const MAX_GUEST_NAME_LENGTH = 100
const MIN_EMAIL_LENGTH = 3
const MAX_EMAIL_LENGTH = 254
const MAX_TOPIC_LENGTH = 200

/** Валидация тела создания Встречи: идентификатор Типа, полная ISO 8601 UTC-метка, имя, email и тема. */
function parseCreateMeetingInput(body: unknown): ParsedMeetingInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, message: 'Тело запроса должно быть JSON-объектом' }
  }

  const { meetingTypeId, start, guestName, guestEmail, topic, ...extra } = body as Record<
    string,
    unknown
  >
  const extraFields = Object.keys(extra)
  if (extraFields.length > 0) {
    return { ok: false, message: `Тело запроса содержит недопустимые поля: ${extraFields.join(', ')}` }
  }

  if (typeof meetingTypeId !== 'number' || !Number.isInteger(meetingTypeId)) {
    return { ok: false, message: 'Идентификатор типа встречи должен быть целым числом' }
  }

  if (typeof start !== 'string' || !ISO_UTC_PATTERN.test(start) || Number.isNaN(Date.parse(start))) {
    return {
      ok: false,
      message: 'Время начала должно быть полной ISO 8601 UTC-меткой, например 2026-12-15T09:00:00.000Z',
    }
  }

  if (typeof guestName !== 'string' || guestName.trim() === '') {
    return { ok: false, message: 'Имя гостя должно быть непустой строкой' }
  }
  if (guestName.length > MAX_GUEST_NAME_LENGTH) {
    return { ok: false, message: 'Имя гостя не должно превышать 100 символов' }
  }

  if (typeof guestEmail !== 'string') {
    return { ok: false, message: 'Email гостя должен быть строкой' }
  }
  if (guestEmail.length < MIN_EMAIL_LENGTH || guestEmail.length > MAX_EMAIL_LENGTH) {
    return { ok: false, message: 'Email гостя должен содержать от 3 до 254 символов' }
  }
  if (!EMAIL_PATTERN.test(guestEmail)) {
    return { ok: false, message: 'Email гостя имеет некорректный формат' }
  }

  let parsedTopic: string | null = null
  if (topic !== undefined) {
    if (typeof topic !== 'string') {
      return { ok: false, message: 'Тема встречи должна быть строкой' }
    }
    if (/[\r\n\u2028\u2029]/.test(topic)) {
      return { ok: false, message: 'Тема встречи должна быть одной строкой без переносов строк' }
    }
    if (topic.length > MAX_TOPIC_LENGTH) {
      return { ok: false, message: 'Тема встречи не должна превышать 200 символов' }
    }
    parsedTopic = topic.trim() === '' ? null : topic
  }

  return { ok: true, value: { meetingTypeId, start, guestName, guestEmail, topic: parsedTopic } }
}

const utcDayStart = (date: Date): number =>
  Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())

/** Правила времени Встречи: окно 14 дней начиная с завтра, рабочие часы 09:00–18:00 UTC, шаг 15 минут. */
function checkMeetingTime(start: Date, durationMinutes: number, now: Date): string | null {
  const todayMs = utcDayStart(now)
  const tomorrowMs = todayMs + MS_PER_DAY
  const windowEndMs = todayMs + BOOKING_WINDOW_DAYS * MS_PER_DAY

  const startDayMs = utcDayStart(start)
  if (startDayMs < tomorrowMs || startDayMs > windowEndMs) {
    return 'Дата встречи должна быть в окне от завтрашнего дня до 14 дней вперёд'
  }

  const startMinutes = (start.getTime() - startDayMs) / MS_PER_MINUTE
  if (startMinutes < WORK_DAY_START_MINUTES) {
    return 'Встреча должна начинаться не раньше 09:00 UTC'
  }
  if (startMinutes + durationMinutes > WORK_DAY_END_MINUTES) {
    return 'Встреча должна заканчиваться не позже 18:00 UTC'
  }
  if (start.getTime() % SLOT_STEP_MS !== 0) {
    return 'Время начала должно быть кратно 15 минутам'
  }
  return null
}

export function buildServer(deps: Partial<ServerDeps> = {}): FastifyInstance {
  const resolved: ServerDeps = {
    store: deps.store ?? createSqliteStore(process.env.DATABASE_PATH ?? 'calendar.db'),
    now: deps.now ?? (() => new Date()),
  }
  const server = Fastify({ logger: true })

  server.get('/api/health', async () => ({ status: 'ok' }))

  server.post('/api/meeting-types', async (request, reply) => {
    const parsed = parseMeetingTypeInput(request.body)
    if (!parsed.ok) {
      return await reply.code(422).send({ message: parsed.message })
    }
    const created = await resolved.store.createMeetingType(parsed.value)
    return await reply.code(201).send(created)
  })

  server.get('/api/meeting-types', async () => resolved.store.listMeetingTypes())

  /** 400 при неразобранном JSON — в единой модели ошибки `{ message }`, а не в стандартной форме Fastify. */
  server.setErrorHandler((error: FastifyError, _request, reply) => {
    if (error.statusCode === 400 && typeof error.code === 'string' && error.code.startsWith('FST_ERR_CTP')) {
      return reply.code(400).send({ message: 'Тело запроса должно быть корректным JSON' })
    }
    return reply.code(error.statusCode ?? 500).send({ message: error.message })
  })

  server.get('/api/meeting-types/:id/slots', async (request, reply) => {
    const { id } = request.params as Record<string, string>
    const typeId = Number(id)
    if (!Number.isInteger(typeId)) {
      return await reply.code(404).send({ message: 'Тип встречи не найден' })
    }

    const type = await resolved.store.getMeetingType(typeId)
    if (type === null) {
      return await reply.code(404).send({ message: 'Тип встречи не найден' })
    }

    const date = (request.query as Record<string, unknown>).date
    const parsedDate = parseDateParam(date)
    if (!parsedDate.ok) {
      return await reply.code(422).send({ message: parsedDate.message })
    }
    if (!isWithinBookingWindow(parsedDate.dateStartMs, resolved.now())) {
      return await reply.code(422).send({
        message: 'Дата должна быть в окне записи: от завтрашнего дня до сегодня плюс 14 дней',
      })
    }

    const { fromIso, toIso } = dayRange(parsedDate.dateStartMs)
    const busy = await resolved.store.listMeetingsInRange(fromIso, toIso)

    return { slots: computeFreeSlots(parsedDate.dateStartMs, type.durationMinutes, busy) }
  })

  /** Предстоящие Встречи всех Типов: фильтр и сортировка в хранилище, «сейчас» — из подставных часов. */
  server.get('/api/meetings', async () =>
    resolved.store.listUpcomingMeetings(resolved.now().toISOString()),
  )

  server.post('/api/meetings', async (request, reply) => {
    const parsed = parseCreateMeetingInput(request.body)
    if (!parsed.ok) {
      return await reply.code(422).send({ message: parsed.message })
    }
    const input = parsed.value

    const type = await resolved.store.getMeetingType(input.meetingTypeId)
    if (type === null) {
      return await reply.code(404).send({ message: 'Тип встречи не найден' })
    }

    const start = new Date(input.start)
    const startIso = start.toISOString()
    const endIso = new Date(start.getTime() + type.durationMinutes * MS_PER_MINUTE).toISOString()

    const timeError = checkMeetingTime(start, type.durationMinutes, resolved.now())
    if (timeError !== null) {
      return await reply.code(422).send({ message: timeError })
    }

    const created = await resolved.store.createMeeting({
      meetingTypeId: type.id,
      start: startIso,
      end: endIso,
      guestName: input.guestName,
      guestEmail: input.guestEmail,
      topic: input.topic,
    })
    if (created === null) {
      return await reply.code(409).send({ message: 'Это время уже занято' })
    }

    return await reply.code(201).send({
      id: created.id,
      meetingType: { id: type.id, title: type.title, durationMinutes: type.durationMinutes },
      start: startIso,
      end: endIso,
      guestName: input.guestName,
      guestEmail: input.guestEmail,
      topic: created.topic,
    })
  })

  server.addHook('onClose', () => {
    resolved.store.close()
  })

  /**
   * Раздача собранного фронтенда в Docker: включается переменной STATIC_DIR с путём
   * к `frontend/dist`. Без переменной поведение не меняется — тесты и dev её не задают.
   */
  const staticDir = process.env.STATIC_DIR
  if (staticDir !== undefined) {
    if (!existsSync(staticDir) || !statSync(staticDir).isDirectory()) {
      throw new Error(`STATIC_DIR указывает на несуществующий каталог: ${staticDir}`)
    }
    server.register(fastifyStatic, { root: staticDir })
    /** SPA-фолбэк: существующие файлы отдаёт @fastify/static, остальное вне /api — index.html. */
    server.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api') || request.method !== 'GET') {
        return reply.code(404).send({ message: 'Не найдено' })
      }
      return reply.sendFile('index.html')
    })
  }

  return server
}
