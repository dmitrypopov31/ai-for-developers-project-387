import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { client, createMeeting } from '@call-calendar/api'
import { buildServer } from '../src/server'
import { createSqliteStore } from '../src/store'

/** «Сегодня» в тестах — 2026-12-14 UTC; окно записи: 15–28 декабря 2026 включительно. */
const now = () => new Date('2026-12-14T12:00:00.000Z')

const day = (december: number, time: string) => `2026-12-${String(december).padStart(2, '0')}T${time}.000Z`

const tmpDir = mkdtempSync(join(tmpdir(), 'call-calendar-meetings-'))
const store = createSqliteStore(join(tmpDir, 'calendar.db'))
const server = buildServer({ store, now })

const talk = await store.createMeetingType({ title: 'Разговор', description: null, durationMinutes: 30 })
const consult = await store.createMeetingType({ title: 'Консультация', description: null, durationMinutes: 60 })
const express = await store.createMeetingType({ title: 'Экспресс', description: null, durationMinutes: 20 })

describe('meetings API', () => {
  let baseUrl = ''

  beforeAll(async () => {
    baseUrl = await server.listen({ port: 0, host: '127.0.0.1' })
    client.setConfig({ baseUrl })
  })

  afterAll(async () => {
    await server.close()
    rmSync(tmpDir, { recursive: true, force: true })
  })

  const book = (meetingTypeId: number, start: string) =>
    createMeeting({ body: { meetingTypeId, start, guestName: 'Мария', guestEmail: 'maria@example.com' } })

  it('creates a meeting tomorrow with end computed from the type duration', async () => {
    const { data: created, response } = await createMeeting({
      body: {
        meetingTypeId: express.id,
        start: day(15, '09:00:00'),
        guestName: 'Анна',
        guestEmail: 'anna@example.com',
      },
      throwOnError: true,
    })

    expect(response.status).toBe(201)
    expect(created).toEqual({
      id: expect.any(Number),
      meetingType: { id: express.id, title: 'Экспресс', durationMinutes: 20 },
      start: day(15, '09:00:00'),
      end: day(15, '09:20:00'),
      guestName: 'Анна',
      guestEmail: 'anna@example.com',
      topic: null,
    })
  })

  /** Прямой HTTP — для тел, которые типы SDK не пропускают. */
  const postMeeting = (body: unknown) =>
    fetch(new URL('/api/meetings', baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })

  describe('booking window: from tomorrow to today + 14 days inclusive', () => {
    const cases = [
      ['today', day(14, '12:00:00'), 422],
      ['tomorrow', day(15, '10:00:00'), 201],
      ['today + 14 days', day(28, '10:00:00'), 201],
      ['today + 15 days', day(29, '10:00:00'), 422],
    ] as const

    it.each(cases)('start date %s returns the expected status', async (_, start, expected) => {
      const { response } = await book(talk.id, start)
      expect(response?.status).toBe(expected)
    })
  })

  describe('working hours 09:00–18:00 UTC: the whole meeting must fit', () => {
    const cases = [
      ['08:45 with a 30-minute type', day(16, '08:45:00'), talk.id, 422],
      ['18:00 with a 30-minute type', day(16, '18:00:00'), talk.id, 422],
      ['17:30 with a 30-minute type', day(16, '17:30:00'), talk.id, 201],
      ['17:30 with a 60-minute type', day(16, '17:30:00'), consult.id, 422],
    ] as const

    it.each(cases)('start at %s returns the expected status', async (_, start, meetingTypeId, expected) => {
      const { response } = await book(meetingTypeId, start)
      expect(response?.status).toBe(expected)
    })
  })

  it('rejects a start that is not a multiple of 15 minutes', async () => {
    const { response } = await book(talk.id, day(21, '09:07:00'))
    expect(response?.status).toBe(422)
  })

  it('rejects an unknown meeting type with 404', async () => {
    const { response, error } = await book(999, day(22, '09:00:00'))

    expect(response?.status).toBe(404)
    expect(error?.message).toContain('Тип встречи')
  })

  describe('guest name and email rules', () => {
    const valid = {
      meetingTypeId: express.id,
      start: day(21, '09:00:00'),
      guestName: 'Мария',
      guestEmail: 'maria@example.com',
    }
    const cases = [
      ['empty name', { ...valid, guestName: '' }, 'Имя'],
      ['whitespace-only name', { ...valid, guestName: '   ' }, 'Имя'],
      ['name longer than 100 characters', { ...valid, guestName: 'а'.repeat(101) }, 'Имя'],
      ['non-string name', { ...valid, guestName: 42 }, 'Имя'],
      ['missing name', { meetingTypeId: express.id, start: valid.start, guestEmail: 'maria@example.com' }, 'Имя'],
      ['email shorter than 3 characters', { ...valid, guestEmail: 'a@' }, 'Email'],
      ['email longer than 254 characters', { ...valid, guestEmail: 'a@b.c'.padEnd(255, 'd') }, 'Email'],
      ['email without @', { ...valid, guestEmail: 'anna.example.com' }, 'Email'],
      ['email with spaces', { ...valid, guestEmail: 'anna @example.com' }, 'Email'],
      ['non-string email', { ...valid, guestEmail: 42 }, 'Email'],
      ['missing email', { meetingTypeId: express.id, start: valid.start, guestName: 'Мария' }, 'Email'],
    ] as const

    it.each(cases)('rejects %s with 422 and a human-readable message', async (_, body, messageHint) => {
      const response = await postMeeting(body)

      expect(response.status).toBe(422)

      const error = (await response.json()) as { message: unknown }
      expect(typeof error.message).toBe('string')
      expect(error.message).toContain(messageHint)
    })
  })

  describe('fields the server computes are rejected (direct HTTP, SDK types do not admit them)', () => {
    const valid = {
      meetingTypeId: express.id,
      start: day(23, '09:00:00'),
      guestName: 'Мария',
      guestEmail: 'maria@example.com',
    }
    const cases = [
      ['end', { ...valid, end: day(23, '09:20:00') }],
      ['durationMinutes', { ...valid, durationMinutes: 5 }],
      ['duration', { ...valid, duration: 5 }],
    ] as const

    it.each(cases)('rejects a smuggled %s with 422', async (fieldName, body) => {
      const response = await postMeeting(body)

      expect(response.status).toBe(422)

      const error = (await response.json()) as { message: unknown }
      expect(typeof error.message).toBe('string')
      expect(error.message).toContain(fieldName)
    })
  })

  it('rejects an unparsed JSON body with 400 and the unified error shape', async () => {
    const response = await postMeeting('{oops')

    expect(response.status).toBe(400)

    const error = (await response.json()) as Record<string, unknown>
    expect(Object.keys(error)).toEqual(['message'])
    expect(error.message).toBe('Тело запроса должно быть корректным JSON')
  })

  it('rejects a valid JSON body that is not an object with 422', async () => {
    const response = await postMeeting([1, 2, 3])

    expect(response.status).toBe(422)

    const error = (await response.json()) as { message: unknown }
    expect(typeof error.message).toBe('string')
  })

  describe('overlap is forbidden across meetings of all types', () => {
    it('rejects a partial overlap with 409 and a human-readable message', async () => {
      await book(consult.id, day(17, '10:00:00'))

      const { response, error } = await book(talk.id, day(17, '10:30:00'))

      expect(response?.status).toBe(409)
      expect(error?.message).toBe('Это время уже занято')
    })

    it('rejects a meeting fully contained in an existing one', async () => {
      await book(consult.id, day(17, '13:00:00'))

      const { response } = await book(express.id, day(17, '13:15:00'))

      expect(response?.status).toBe(409)
    })

    it('rejects an overlap between meetings of different types', async () => {
      await book(talk.id, day(17, '15:00:00'))

      const { response } = await book(consult.id, day(17, '15:15:00'))

      expect(response?.status).toBe(409)
    })

    it('allows a meeting starting right after an existing one', async () => {
      await book(talk.id, day(18, '12:00:00'))

      const { response } = await book(talk.id, day(18, '12:30:00'))

      expect(response?.status).toBe(201)
    })

    it('allows a meeting ending right before an existing one', async () => {
      await book(talk.id, day(18, '14:00:00'))

      const { response } = await book(talk.id, day(18, '13:30:00'))

      expect(response?.status).toBe(201)
    })
  })

  describe('concurrent requests never double-book', () => {
    it('two parallel requests on overlapping intervals of different types: exactly one wins', async () => {
      const results = await Promise.all([
        book(consult.id, day(19, '09:00:00')),
        book(talk.id, day(19, '09:00:00')),
      ])

      const statuses = results.map(({ response }) => response?.status).sort()
      expect(statuses).toEqual([201, 409])
    })

    it('eight parallel requests on the same interval: one 201, seven 409, one meeting in the DB', async () => {
      const results = await Promise.all(
        Array.from({ length: 8 }, () => book(talk.id, day(20, '09:00:00'))),
      )

      const statuses = results.map(({ response }) => response?.status).sort()
      expect(statuses).toEqual([201, 409, 409, 409, 409, 409, 409, 409])

      const meetings = await store.listMeetings()
      expect(meetings.filter((meeting) => meeting.start === day(20, '09:00:00'))).toHaveLength(1)
    })
  })
})
