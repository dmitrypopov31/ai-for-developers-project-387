import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { client, createMeeting, listMeetings } from '@call-calendar/api'
import { buildServer } from '../src/server'
import { createSqliteStore } from '../src/store'

/** «Сейчас» в тестах — 2026-12-14T12:00:00 UTC; окно записи: 15–28 декабря 2026 включительно. */
const now = () => new Date('2026-12-14T12:00:00.000Z')

const day = (december: number, time: string) => `2026-12-${String(december).padStart(2, '0')}T${time}.000Z`

const tmpDir = mkdtempSync(join(tmpdir(), 'call-calendar-topic-'))
const store = createSqliteStore(join(tmpDir, 'calendar.db'))
const server = buildServer({ store, now })
const talk = await store.createMeetingType({ title: 'Разговор', description: null, durationMinutes: 30 })

describe('тема Встречи от Гостя', () => {
  let baseUrl = ''

  beforeAll(async () => {
    baseUrl = await server.listen({ port: 0, host: '127.0.0.1' })
    client.setConfig({ baseUrl })
  })

  afterAll(async () => {
    await server.close()
    rmSync(tmpDir, { recursive: true, force: true })
  })

  /** Прямой HTTP — для тел, которые типы SDK не пропускают. */
  const postMeeting = (body: unknown) =>
    fetch(new URL('/api/meetings', baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

  it('создаёт Встречу с темой, возвращает её в ответе и в списке предстоящих Встреч', async () => {
    const { data: created, response } = await createMeeting({
      body: {
        meetingTypeId: talk.id,
        start: day(15, '09:00:00'),
        guestName: 'Анна',
        guestEmail: 'anna@example.com',
        topic: 'Обсудить проект',
      },
      throwOnError: true,
    })

    expect(response.status).toBe(201)
    expect(created).toEqual({
      id: expect.any(Number),
      meetingType: { id: talk.id, title: 'Разговор', durationMinutes: 30 },
      start: day(15, '09:00:00'),
      end: day(15, '09:30:00'),
      guestName: 'Анна',
      guestEmail: 'anna@example.com',
      topic: 'Обсудить проект',
    })

    const { data: meetings } = await listMeetings({ throwOnError: true })
    expect(meetings).toContainEqual(created)
  })

  it('принимает тему максимальной длины 200 символов', async () => {
    const topic = 'а'.repeat(200)
    const { data: created, response } = await createMeeting({
      body: {
        meetingTypeId: talk.id,
        start: day(15, '10:00:00'),
        guestName: 'Борис',
        guestEmail: 'boris@example.com',
        topic,
      },
      throwOnError: true,
    })

    expect(response.status).toBe(201)
    expect(created.topic).toBe(topic)
  })

  it('создаёт Встречу без темы с topic: null в ответе и списке', async () => {
    const { data: created, response } = await createMeeting({
      body: {
        meetingTypeId: talk.id,
        start: day(15, '11:00:00'),
        guestName: 'Вера',
        guestEmail: 'vera@example.com',
      },
      throwOnError: true,
    })

    expect(response.status).toBe(201)
    expect(created.topic).toBeNull()

    const { data: meetings } = await listMeetings({ throwOnError: true })
    expect(meetings?.find((meeting) => meeting.id === created.id)?.topic).toBeNull()
  })

  it('трактует пустую и пробельную тему как отсутствие темы', async () => {
    const empty = await createMeeting({
      body: {
        meetingTypeId: talk.id,
        start: day(15, '12:00:00'),
        guestName: 'Глеб',
        guestEmail: 'gleb@example.com',
        topic: '',
      },
      throwOnError: true,
    })
    const spaces = await createMeeting({
      body: {
        meetingTypeId: talk.id,
        start: day(15, '13:00:00'),
        guestName: 'Дарья',
        guestEmail: 'darya@example.com',
        topic: '   ',
      },
      throwOnError: true,
    })

    expect(empty.data.topic).toBeNull()
    expect(spaces.data.topic).toBeNull()

    const { data: meetings } = await listMeetings({ throwOnError: true })
    expect(meetings?.find((meeting) => meeting.id === empty.data.id)?.topic).toBeNull()
    expect(meetings?.find((meeting) => meeting.id === spaces.data.id)?.topic).toBeNull()
  })

  describe('валидация темы', () => {
    const validBase = {
      meetingTypeId: talk.id,
      start: day(16, '09:00:00'),
      guestName: 'Мария',
      guestEmail: 'maria@example.com',
    }
    const invalidCases = [
      ['длиннее 200 символов', { ...validBase, topic: 'а'.repeat(201) }],
      ['с переносом строки \\n', { ...validBase, topic: 'Первая строка\nВторая строка' }],
      ['с переносом строки \\r\\n', { ...validBase, topic: 'Первая строка\r\nВторая строка' }],
      ['с разделителем строк U+2028', { ...validBase, topic: 'Первая строка\u2028Вторая строка' }],
      ['с разделителем абзацев U+2029', { ...validBase, topic: 'Первая строка\u2029Вторая строка' }],
      ['не строка (число)', { ...validBase, topic: 42 }],
      ['не строка (null)', { ...validBase, topic: null }],
      ['не строка (массив)', { ...validBase, topic: ['Тема'] }],
    ] as const

    it.each(invalidCases)(
      'отклоняет тему %s с 422 в единой модели ошибки',
      async (_name, body) => {
        const response = await postMeeting(body)

        expect(response.status).toBe(422)

        const error = (await response.json()) as Record<string, unknown>
        expect(Object.keys(error)).toEqual(['message'])
        expect(typeof error.message).toBe('string')
        expect((error.message as string).toLowerCase()).toContain('тем')
      },
    )

    it('не сохраняет Встречу с некорректной темой', async () => {
      const { data: meetings } = await listMeetings({ throwOnError: true })
      expect(meetings?.some((meeting) => meeting.start === day(16, '09:00:00'))).toBe(false)
    })
  })

  describe('конфликт времени не сохраняет тему отклонённого запроса', () => {
    it('возвращает 409 при пересечении с темой и оставляет тему первой Встречи прежней', async () => {
      const { data: first } = await createMeeting({
        body: {
          meetingTypeId: talk.id,
          start: day(17, '10:00:00'),
          guestName: 'Елена',
          guestEmail: 'elena@example.com',
          topic: 'Первая тема',
        },
        throwOnError: true,
      })

      const { response, error } = await createMeeting({
        body: {
          meetingTypeId: talk.id,
          start: day(17, '10:15:00'),
          guestName: 'Жанна',
          guestEmail: 'zhanna@example.com',
          topic: 'Вторая тема',
        },
      })

      expect(response?.status).toBe(409)
      expect(error?.message).toBe('Это время уже занято')

      const { data: meetings } = await listMeetings({ throwOnError: true })
      const atSlot = meetings?.filter((meeting) => meeting.start === day(17, '10:00:00')) ?? []
      expect(atSlot).toHaveLength(1)
      expect(atSlot[0].id).toBe(first.id)
      expect(atSlot[0].topic).toBe('Первая тема')
      expect(meetings?.some((meeting) => meeting.topic === 'Вторая тема')).toBe(false)
    })

    it('отклоняет пересечение с темой поверх Встречи без темы и не сохраняет отклонённую тему', async () => {
      await createMeeting({
        body: {
          meetingTypeId: talk.id,
          start: day(17, '12:00:00'),
          guestName: 'Зоя',
          guestEmail: 'zoya@example.com',
        },
        throwOnError: true,
      })

      const { response } = await createMeeting({
        body: {
          meetingTypeId: talk.id,
          start: day(17, '12:15:00'),
          guestName: 'Игорь',
          guestEmail: 'igor@example.com',
          topic: 'Отклонённая тема',
        },
      })

      expect(response?.status).toBe(409)

      const { data: meetings } = await listMeetings({ throwOnError: true })
      expect(meetings?.some((meeting) => meeting.topic === 'Отклонённая тема')).toBe(false)
      expect(
        meetings?.find(
          (meeting) => meeting.start === day(17, '12:00:00') && meeting.guestEmail === 'zoya@example.com',
        )?.topic,
      ).toBeNull()
    })

    it('одновременные запросы с темами на один интервал создают только одну Встречу', async () => {
      const starts = day(18, '09:00:00')
      const results = await Promise.all(
        Array.from({ length: 4 }, (_, index) =>
          createMeeting({
            body: {
              meetingTypeId: talk.id,
              start: starts,
              guestName: `Гость ${index}`,
              guestEmail: `guest${index}@example.com`,
              topic: `Тема ${index}`,
            },
          }),
        ),
      )

      const statuses = results.map(({ response }) => response?.status).sort()
      expect(statuses).toEqual([201, 409, 409, 409])

      const winner = results.find(({ response }) => response?.status === 201)
      const { data: meetings } = await listMeetings({ throwOnError: true })
      const atSlot = meetings?.filter((meeting) => meeting.start === starts) ?? []
      expect(atSlot).toHaveLength(1)
      expect(atSlot[0].topic).toBe(winner?.data?.topic)
    })
  })
})
