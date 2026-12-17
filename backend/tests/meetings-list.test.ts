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

const tmpDir = mkdtempSync(join(tmpdir(), 'call-calendar-meetings-list-'))
const store = createSqliteStore(join(tmpDir, 'calendar.db'))
const server = buildServer({ store, now })

const talk = await store.createMeetingType({ title: 'Разговор', description: null, durationMinutes: 30 })
const consult = await store.createMeetingType({
  title: 'Консультация',
  description: null,
  durationMinutes: 60,
})
const express = await store.createMeetingType({ title: 'Экспресс', description: null, durationMinutes: 20 })

describe('meetings list API', () => {
  beforeAll(async () => {
    const baseUrl = await server.listen({ port: 0, host: '127.0.0.1' })
    client.setConfig({ baseUrl })
  })

  afterAll(async () => {
    await server.close()
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('returns an empty list when every meeting has already started', async () => {
    // Начавшаяся утром «сегодня» Встреча — до подставного «сейчас»; окно записи её
    // через API не создать, поэтому сеем напрямую в хранилище.
    await store.createMeeting({
      meetingTypeId: talk.id,
      start: day(14, '09:00:00'),
      end: day(14, '09:30:00'),
      guestName: 'Ольга',
      guestEmail: 'olga@example.com',
      topic: null,
    })

    const { data, response } = await listMeetings({ throwOnError: true })

    expect(response.status).toBe(200)
    expect(data).toEqual([])
  })

  it('includes a meeting that starts exactly at now', async () => {
    await store.createMeeting({
      meetingTypeId: express.id,
      start: day(14, '12:00:00'),
      end: day(14, '12:20:00'),
      guestName: 'Пётр',
      guestEmail: 'petr@example.com',
      topic: null,
    })

    const { data } = await listMeetings({ throwOnError: true })

    expect(data).toHaveLength(1)
    expect(data?.[0]).toEqual({
      id: expect.any(Number),
      meetingType: { id: express.id, title: 'Экспресс', durationMinutes: 20 },
      start: day(14, '12:00:00'),
      end: day(14, '12:20:00'),
      guestName: 'Пётр',
      guestEmail: 'petr@example.com',
      topic: null,
    })
  })

  it('lists upcoming meetings of all types in ascending start order across days', async () => {
    // Бронируем через API — три Типа на трёх днях в окне записи; созданный порядок
    // намеренно обратен ожидаемому, чтобы список доказывал сортировку.
    await createMeeting({
      body: {
        meetingTypeId: express.id,
        start: day(20, '15:00:00'),
        guestName: 'Мария',
        guestEmail: 'maria@example.com',
      },
      throwOnError: true,
    })
    await createMeeting({
      body: {
        meetingTypeId: talk.id,
        start: day(15, '09:00:00'),
        guestName: 'Анна',
        guestEmail: 'anna@example.com',
      },
      throwOnError: true,
    })
    await createMeeting({
      body: {
        meetingTypeId: consult.id,
        start: day(17, '10:00:00'),
        guestName: 'Иван',
        guestEmail: 'ivan@example.com',
      },
      throwOnError: true,
    })

    const { data } = await listMeetings({ throwOnError: true })

    expect(data).toEqual([
      {
        id: expect.any(Number),
        meetingType: { id: express.id, title: 'Экспресс', durationMinutes: 20 },
        start: day(14, '12:00:00'),
        end: day(14, '12:20:00'),
        guestName: 'Пётр',
        guestEmail: 'petr@example.com',
        topic: null,
      },
      {
        id: expect.any(Number),
        meetingType: { id: talk.id, title: 'Разговор', durationMinutes: 30 },
        start: day(15, '09:00:00'),
        end: day(15, '09:30:00'),
        guestName: 'Анна',
        guestEmail: 'anna@example.com',
        topic: null,
      },
      {
        id: expect.any(Number),
        meetingType: { id: consult.id, title: 'Консультация', durationMinutes: 60 },
        start: day(17, '10:00:00'),
        end: day(17, '11:00:00'),
        guestName: 'Иван',
        guestEmail: 'ivan@example.com',
        topic: null,
      },
      {
        id: expect.any(Number),
        meetingType: { id: express.id, title: 'Экспресс', durationMinutes: 20 },
        start: day(20, '15:00:00'),
        end: day(20, '15:20:00'),
        guestName: 'Мария',
        guestEmail: 'maria@example.com',
        topic: null,
      },
    ])
  })
})
