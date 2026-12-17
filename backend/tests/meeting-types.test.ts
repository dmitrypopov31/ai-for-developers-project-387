import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { client, createMeetingType, listMeetingTypes } from '@call-calendar/api'
import { buildServer } from '../src/server'
import { createSqliteStore } from '../src/store'

describe('meeting types API', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'call-calendar-types-'))
  const server = buildServer({
    store: createSqliteStore(join(tmpDir, 'calendar.db')),
    now: () => new Date('2026-12-14T12:00:00.000Z'),
  })

  let baseUrl = ''

  beforeAll(async () => {
    baseUrl = await server.listen({ port: 0, host: '127.0.0.1' })
    client.setConfig({ baseUrl })
  })

  afterAll(async () => {
    await server.close()
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('creates a meeting type and returns it in the list via the generated SDK', async () => {
    const { data: created, response } = await createMeetingType({
      body: { title: 'Знакомство', description: 'Первый созвон', durationMinutes: 30 },
      throwOnError: true,
    })

    expect(response.status).toBe(201)
    expect(created).toEqual({
      id: 1,
      title: 'Знакомство',
      description: 'Первый созвон',
      durationMinutes: 30,
    })

    const { data: types } = await listMeetingTypes({ throwOnError: true })
    expect(types).toEqual([created])
  })

  it('creates a meeting type without description (description is null)', async () => {
    const { data: created, response } = await createMeetingType({
      body: { title: 'Экспресс', durationMinutes: 15 },
      throwOnError: true,
    })

    expect(response.status).toBe(201)
    expect(created).toEqual({ id: 2, title: 'Экспресс', description: null, durationMinutes: 15 })
  })

  describe('POST /api/meeting-types validation', () => {
    const invalidCases = [
      ['empty title', { title: '', durationMinutes: 30 }, 'Назван'],
      ['whitespace-only title', { title: '   ', durationMinutes: 30 }, 'Назван'],
      ['title longer than 100 characters', { title: 'а'.repeat(101), durationMinutes: 30 }, 'Назван'],
      ['non-string title', { title: 42, durationMinutes: 30 }, 'Назван'],
      ['missing title', { durationMinutes: 30 }, 'Назван'],
      ['description longer than 500 characters', { title: 'Созвон', description: 'а'.repeat(501), durationMinutes: 30 }, 'Описан'],
      ['non-string description', { title: 'Созвон', description: 42, durationMinutes: 30 }, 'Описан'],
      ['duration below 5 minutes', { title: 'Созвон', durationMinutes: 4 }, 'Длительн'],
      ['duration above 540 minutes', { title: 'Созвон', durationMinutes: 541 }, 'Длительн'],
      ['fractional duration', { title: 'Созвон', durationMinutes: 7.5 }, 'Длительн'],
      ['non-number duration', { title: 'Созвон', durationMinutes: '30' }, 'Длительн'],
      ['missing duration', { title: 'Созвон' }, 'Длительн'],
    ] as const

    it.each(invalidCases)(
      'rejects %s with 422 and a human-readable message',
      async (_, body, messageHint) => {
        const response = await fetch(new URL('/api/meeting-types', baseUrl), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })

        expect(response.status).toBe(422)

        const error = (await response.json()) as { message: unknown }
        expect(typeof error.message).toBe('string')
        expect(error.message).toContain(messageHint)
      },
    )
  })
})
