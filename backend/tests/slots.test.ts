import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { client, createMeetingType, listMeetingTypeSlots } from '@call-calendar/api'
import { buildServer } from '../src/server'
import { createSqliteStore } from '../src/store'

describe('GET /api/meeting-types/:id/slots', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'call-calendar-slots-'))
  const dbPath = join(tmpDir, 'calendar.db')
  const now = () => new Date('2026-12-14T12:00:00.000Z')
  const server = buildServer({
    store: createSqliteStore(dbPath),
    now,
  })

  /** Занятая Встреча появится в базе прямым SQL: API создания Встреч ещё нет. */
  const seedMeeting = (meetingTypeId: number, start: string, end: string) => {
    const db = new DatabaseSync(dbPath)
    db.prepare(
      'INSERT INTO meetings (meeting_type_id, start, end, guest_name, guest_email) VALUES (?, ?, ?, ?, ?)',
    ).run(meetingTypeId, start, end, 'Гость', 'guest@example.com')
    db.close()
  }

  beforeAll(async () => {
    const baseUrl = await server.listen({ port: 0, host: '127.0.0.1' })
    client.setConfig({ baseUrl })
  })

  afterAll(async () => {
    await server.close()
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('lists slot start times for an empty day inside the 14-day window', async () => {
    const { data: type } = await createMeetingType({
      body: { title: 'Созвон', durationMinutes: 30 },
      throwOnError: true,
    })

    const { data, response } = await listMeetingTypeSlots({
      path: { id: type.id },
      query: { date: '2026-12-15' },
      throwOnError: true,
    })

    expect(response.status).toBe(200)
    expect(data.slots.at(0)).toBe('2026-12-15T09:00:00.000Z')
    expect(data.slots.at(-1)).toBe('2026-12-15T17:30:00.000Z')
    expect(data.slots).toHaveLength(35)
  })

  it('excludes slots overlapping a meeting of another type and keeps adjacent ones', async () => {
    const { data: type } = await createMeetingType({
      body: { title: 'Тридцать', durationMinutes: 30 },
      throwOnError: true,
    })
    const { data: otherType } = await createMeetingType({
      body: { title: 'Другой формат', durationMinutes: 20 },
      throwOnError: true,
    })
    seedMeeting(otherType.id, '2026-12-16T10:00:00.000Z', '2026-12-16T10:30:00.000Z')

    const { data, response } = await listMeetingTypeSlots({
      path: { id: type.id },
      query: { date: '2026-12-16' },
      throwOnError: true,
    })

    expect(response.status).toBe(200)
    expect(data.slots).toContain('2026-12-16T09:30:00.000Z')
    expect(data.slots).not.toContain('2026-12-16T09:45:00.000Z')
    expect(data.slots).not.toContain('2026-12-16T10:00:00.000Z')
    expect(data.slots).not.toContain('2026-12-16T10:15:00.000Z')
    expect(data.slots).toContain('2026-12-16T10:30:00.000Z')
    expect(data.slots).toHaveLength(32)
  })

  it('returns an empty list, not an error, when the whole working day is busy', async () => {
    const { data: type } = await createMeetingType({
      body: { title: 'Полдня', durationMinutes: 30 },
      throwOnError: true,
    })
    seedMeeting(type.id, '2026-12-17T09:00:00.000Z', '2026-12-17T13:00:00.000Z')
    seedMeeting(type.id, '2026-12-17T13:00:00.000Z', '2026-12-17T18:00:00.000Z')

    const { data, response } = await listMeetingTypeSlots({
      path: { id: type.id },
      query: { date: '2026-12-17' },
      throwOnError: true,
    })

    expect(response.status).toBe(200)
    expect(data.slots).toEqual([])
  })

  it('offers 17:30 for a 20-minute type but not for a 60-minute one', async () => {
    const { data: shortType } = await createMeetingType({
      body: { title: 'Экспресс', durationMinutes: 20 },
      throwOnError: true,
    })
    const { data: hourType } = await createMeetingType({
      body: { title: 'Часовой', durationMinutes: 60 },
      throwOnError: true,
    })

    const { data: shortSlots } = await listMeetingTypeSlots({
      path: { id: shortType.id },
      query: { date: '2026-12-18' },
      throwOnError: true,
    })
    const { data: hourSlots } = await listMeetingTypeSlots({
      path: { id: hourType.id },
      query: { date: '2026-12-18' },
      throwOnError: true,
    })

    expect(shortSlots.slots.at(0)).toBe('2026-12-18T09:00:00.000Z')
    expect(shortSlots.slots).toContain('2026-12-18T17:30:00.000Z')
    expect(hourSlots.slots.at(0)).toBe('2026-12-18T09:00:00.000Z')
    expect(hourSlots.slots.at(-1)).toBe('2026-12-18T17:00:00.000Z')
    expect(hourSlots.slots).not.toContain('2026-12-18T17:15:00.000Z')
    expect(hourSlots.slots).not.toContain('2026-12-18T17:30:00.000Z')
  })

  describe('14-day booking window', () => {
    it('rejects today with 422', async () => {
      const { data: type } = await createMeetingType({
        body: { title: 'Сегодня', durationMinutes: 30 },
        throwOnError: true,
      })

      const { response, error } = await listMeetingTypeSlots({
        path: { id: type.id },
        query: { date: '2026-12-14' },
      })

      expect(response?.status).toBe(422)
      expect((error as { message?: string }).message).toContain('окн')
    })

    it('rejects the day after today+14 with 422', async () => {
      const { data: type } = await createMeetingType({
        body: { title: 'Далеко', durationMinutes: 30 },
        throwOnError: true,
      })

      const { response, error } = await listMeetingTypeSlots({
        path: { id: type.id },
        query: { date: '2026-12-29' },
      })

      expect(response?.status).toBe(422)
      expect((error as { message?: string }).message).toContain('окн')
    })

    it('accepts the last day of the window: today+14', async () => {
      const { data: type } = await createMeetingType({
        body: { title: 'Край окна', durationMinutes: 30 },
        throwOnError: true,
      })

      const { data, response } = await listMeetingTypeSlots({
        path: { id: type.id },
        query: { date: '2026-12-28' },
        throwOnError: true,
      })

      expect(response.status).toBe(200)
      expect(data.slots.at(0)).toBe('2026-12-28T09:00:00.000Z')
      expect(data.slots).toHaveLength(35)
    })
  })

  it('rejects an unknown meeting type with 404', async () => {
    const { response, error } = await listMeetingTypeSlots({
      path: { id: 9999 },
      query: { date: '2026-12-15' },
    })

    expect(response?.status).toBe(404)
    expect((error as { message?: string }).message).toContain('не найден')
  })

  describe('invalid date', () => {
    it.each([
      ['not a calendar date format', '15.12.2026'],
      ['nonexistent calendar date', '2026-11-31'],
    ])('rejects %s with 422', async (_, date) => {
      const { data: type } = await createMeetingType({
        body: { title: 'Формат даты', durationMinutes: 30 },
        throwOnError: true,
      })

      const { response, error } = await listMeetingTypeSlots({
        path: { id: type.id },
        query: { date },
      })

      expect(response?.status).toBe(422)
      expect((error as { message?: string }).message).toContain('YYYY-MM-DD')
    })
  })
})
