import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { client, health } from '@call-calendar/api'
import { buildServer } from '../src/server'
import { createSqliteStore } from '../src/store'

describe('GET /api/health', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'call-calendar-health-'))
  const server = buildServer({
    store: createSqliteStore(join(tmpDir, 'calendar.db')),
    now: () => new Date('2026-12-14T12:00:00.000Z'),
  })

  afterAll(async () => {
    await server.close()
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('responds with HTTP 200 and {"status":"ok"} via the generated SDK', async () => {
    const baseUrl = await server.listen({ port: 0, host: '127.0.0.1' })
    client.setConfig({ baseUrl })

    const { data, response } = await health({ throwOnError: true })

    expect(response.status).toBe(200)
    expect(data).toEqual({ status: 'ok' })
  })
})
