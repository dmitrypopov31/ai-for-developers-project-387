import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createSqliteStore } from '../src/store'

const tmpDir = mkdtempSync(join(tmpdir(), 'call-calendar-store-'))

afterAll(() => {
  rmSync(tmpDir, { recursive: true, force: true })
})

describe('createSqliteStore', () => {
  it('создаёт каталог базы, если его нет, — файл тома монтируется в пустую директорию', async () => {
    const dbPath = join(tmpDir, 'nested', 'calendar.db')

    const store = createSqliteStore(dbPath)
    const created = await store.createMeetingType({
      title: 'Разговор',
      description: null,
      durationMinutes: 30,
    })
    store.close()

    expect(created.title).toBe('Разговор')

    // Тот же путь открывается повторно — данные пережили закрытие хранилища.
    const reopened = createSqliteStore(dbPath)
    const types = await reopened.listMeetingTypes()
    reopened.close()

    expect(types.map((type) => type.id)).toEqual([created.id])
  })
})
