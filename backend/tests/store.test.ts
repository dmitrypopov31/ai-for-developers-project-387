import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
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

  it('мигрирует старую базу без колонки темы: сохраняет Встречи и читает их с topic: null', async () => {
    const dbPath = join(tmpDir, 'legacy.db')
    const legacy = new DatabaseSync(dbPath)
    legacy.exec(`
      CREATE TABLE meeting_types (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT,
        duration_minutes INTEGER NOT NULL
      );
      CREATE TABLE meetings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        meeting_type_id INTEGER NOT NULL,
        start TEXT NOT NULL,
        end TEXT NOT NULL,
        guest_name TEXT NOT NULL,
        guest_email TEXT NOT NULL
      );
    `)
    legacy
      .prepare('INSERT INTO meeting_types (title, description, duration_minutes) VALUES (?, ?, ?)')
      .run('Старый формат', null, 30)
    legacy
      .prepare(
        'INSERT INTO meetings (meeting_type_id, start, end, guest_name, guest_email) VALUES (?, ?, ?, ?, ?)',
      )
      .run(1, '2026-12-15T09:00:00.000Z', '2026-12-15T09:30:00.000Z', 'Ольга', 'olga@example.com')
    legacy.close()

    const migrated = createSqliteStore(dbPath)
    const oldMeetings = await migrated.listMeetings()
    expect(oldMeetings).toEqual([
      {
        id: 1,
        meetingTypeId: 1,
        start: '2026-12-15T09:00:00.000Z',
        end: '2026-12-15T09:30:00.000Z',
        guestName: 'Ольга',
        guestEmail: 'olga@example.com',
        topic: null,
      },
    ])
    expect(await migrated.listUpcomingMeetings('2026-12-14T12:00:00.000Z')).toEqual([
      {
        id: 1,
        meetingType: { id: 1, title: 'Старый формат', durationMinutes: 30 },
        start: '2026-12-15T09:00:00.000Z',
        end: '2026-12-15T09:30:00.000Z',
        guestName: 'Ольга',
        guestEmail: 'olga@example.com',
        topic: null,
      },
    ])

    const withTopic = await migrated.createMeeting({
      meetingTypeId: 1,
      start: '2026-12-15T10:00:00.000Z',
      end: '2026-12-15T10:30:00.000Z',
      guestName: 'Пётр',
      guestEmail: 'petr@example.com',
      topic: 'Новая тема',
    })
    const withoutTopic = await migrated.createMeeting({
      meetingTypeId: 1,
      start: '2026-12-15T11:00:00.000Z',
      end: '2026-12-15T11:30:00.000Z',
      guestName: 'Иван',
      guestEmail: 'ivan@example.com',
      topic: null,
    })
    migrated.close()

    // Повторное открытие после миграции: старые и новые Встречи на месте.
    const reopened = createSqliteStore(dbPath)
    const all = await reopened.listMeetings()
    reopened.close()

    expect(all).toHaveLength(3)
    expect(all.find((meeting) => meeting.id === 1)?.topic).toBeNull()
    expect(all.find((meeting) => meeting.id === withTopic?.id)).toMatchObject({
      guestName: 'Пётр',
      guestEmail: 'petr@example.com',
      topic: 'Новая тема',
    })
    expect(all.find((meeting) => meeting.id === withoutTopic?.id)).toMatchObject({
      guestName: 'Иван',
      guestEmail: 'ivan@example.com',
      topic: null,
    })
  })
})
