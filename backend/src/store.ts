import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite'

/** Тип встречи — формат звонка из каталога. */
export interface MeetingType {
  id: number
  title: string
  description: string | null
  durationMinutes: number
}

/** Данные нового Типа встречи после валидации. */
export interface NewMeetingType {
  title: string
  description: string | null
  durationMinutes: number
}

/**
 * Встреча — забронированный интервал; метки времени — строки ISO 8601 UTC.
 * Данные Типа добавляет сервер: хранилище знает только его идентификатор.
 */
export interface Meeting {
  id: number
  meetingTypeId: number
  start: string
  end: string
  guestName: string
  guestEmail: string
  topic: string | null
}

/** Предстоящая Встреча: единая модель с данными Типа встречи из каталога. */
export interface UpcomingMeeting {
  id: number
  meetingType: { id: number; title: string; durationMinutes: number }
  start: string
  end: string
  guestName: string
  guestEmail: string
  topic: string | null
}

/** Данные новой Встречи после валидации: интервал уже вычислен из длительности Типа. */
export interface NewMeeting {
  meetingTypeId: number
  start: string
  end: string
  guestName: string
  guestEmail: string
  topic: string | null
}

/** Хранилище: единственный источник Types и Встреч для фабрики сервера. */
export interface MeetingTypeStore {
  createMeetingType(input: NewMeetingType): Promise<MeetingType>
  listMeetingTypes(): Promise<MeetingType[]>
  getMeetingType(id: number): Promise<MeetingType | null>

  /** Встречи, пересекающие полуоткрытый интервал [from, to); примыкание не считается. */
  listMeetingsInRange(from: string, to: string): Promise<Meeting[]>
  createMeeting(input: NewMeeting): Promise<Meeting | null>
  listMeetings(): Promise<Meeting[]>

  /** Предстоящие Встречи всех Типов: не начались к моменту `nowIso`, по возрастанию старта. */
  listUpcomingMeetings(nowIso: string): Promise<UpcomingMeeting[]>
  close(): void
}

const schema = `
  CREATE TABLE IF NOT EXISTS meeting_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    duration_minutes INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS meetings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    meeting_type_id INTEGER NOT NULL,
    start TEXT NOT NULL,
    end TEXT NOT NULL,
    guest_name TEXT NOT NULL,
    guest_email TEXT NOT NULL,
    topic TEXT
  )
`

const toMeetingType = (row: Record<string, SQLOutputValue>): MeetingType => ({
  id: Number(row.id),
  title: String(row.title),
  description: row.description === null ? null : String(row.description),
  durationMinutes: Number(row.duration_minutes),
})

const toMeeting = (row: Record<string, SQLOutputValue>): Meeting => ({
  id: Number(row.id),
  meetingTypeId: Number(row.meeting_type_id),
  start: String(row.start),
  end: String(row.end),
  guestName: String(row.guest_name),
  guestEmail: String(row.guest_email),
  topic: row.topic === null || row.topic === undefined ? null : String(row.topic),
})

/** SQLite-хранилище на встроенном драйвере node:sqlite. */
export function createSqliteStore(databasePath: string): MeetingTypeStore {
  // Каталог создаётся при необходимости: в контейнере DATABASE_PATH указывает в том.
  mkdirSync(dirname(databasePath), { recursive: true })
  const db = new DatabaseSync(databasePath)
  db.exec(schema)

  // Миграция уже существующей базы: старая таблица meetings создана без колонки topic.
  const meetingColumns = db.prepare('PRAGMA table_info(meetings)').all() as Array<
    Record<string, SQLOutputValue>
  >
  if (!meetingColumns.some((column) => column.name === 'topic')) {
    db.exec('ALTER TABLE meetings ADD COLUMN topic TEXT')
  }

  const insert = db.prepare(
    'INSERT INTO meeting_types (title, description, duration_minutes) VALUES (?, ?, ?)',
  )
  const selectAll = db.prepare(
    'SELECT id, title, description, duration_minutes FROM meeting_types ORDER BY id',
  )
  const selectById = db.prepare(
    'SELECT id, title, description, duration_minutes FROM meeting_types WHERE id = ?',
  )
  const selectMeetingsInRange = db.prepare(
    'SELECT id, meeting_type_id, start, end, guest_name, guest_email, topic FROM meetings WHERE start < @to AND end > @from ORDER BY start',
  )
  const insertMeeting = db.prepare(
    'INSERT INTO meetings (meeting_type_id, start, end, guest_name, guest_email, topic) VALUES (?, ?, ?, ?, ?, ?)',
  )
  const selectAllMeetings = db.prepare(
    'SELECT id, meeting_type_id, start, end, guest_name, guest_email, topic FROM meetings ORDER BY id',
  )
  /** Предстоящие: `start >= nowIso`, Тип — соединением с каталогом. */
  const selectUpcomingMeetings = db.prepare(
    `SELECT m.id, m.start, m.end, m.guest_name, m.guest_email, m.topic,
            t.id AS type_id, t.title AS type_title, t.duration_minutes AS type_duration_minutes
     FROM meetings m
     JOIN meeting_types t ON t.id = m.meeting_type_id
     WHERE m.start >= ?
     ORDER BY m.start`,
  )
  /** Полуоткрытые интервалы `[start, end)`: пересечение — когда начала и концы строго перекрываются. */
  const selectOverlapping = db.prepare('SELECT id FROM meetings WHERE start < ? AND end > ?')

  const toUpcomingMeeting = (row: Record<string, SQLOutputValue>): UpcomingMeeting => ({
    id: Number(row.id),
    meetingType: {
      id: Number(row.type_id),
      title: String(row.type_title),
      durationMinutes: Number(row.type_duration_minutes),
    },
    start: String(row.start),
    end: String(row.end),
    guestName: String(row.guest_name),
    guestEmail: String(row.guest_email),
    topic: row.topic === null || row.topic === undefined ? null : String(row.topic),
  })

  return {
    async createMeetingType(input) {
      const result = insert.run(input.title, input.description, input.durationMinutes)
      return { id: Number(result.lastInsertRowid), ...input }
    },

    async listMeetingTypes() {
      return selectAll.all().map(toMeetingType)
    },

    async getMeetingType(id) {
      const row = selectById.get(id) as Record<string, SQLOutputValue> | undefined
      return row === undefined ? null : toMeetingType(row)
    },

    async listMeetingsInRange(from, to) {
      return selectMeetingsInRange.all({ from, to }).map(toMeeting)
    },

    async createMeeting(input) {
      // ADR-0002: транзакция записи открыта ДО проверки пересечений —
      // одновременные запросы не дают двойного бронирования.
      const topic = input.topic ?? null
      db.exec('BEGIN IMMEDIATE')
      let inserted = false
      try {
        const overlapping = selectOverlapping.get(input.end, input.start)
        if (overlapping !== undefined) {
          return null
        }
        const result = insertMeeting.run(
          input.meetingTypeId,
          input.start,
          input.end,
          input.guestName,
          input.guestEmail,
          topic,
        )
        inserted = true
        return { id: Number(result.lastInsertRowid), ...input, topic }
      } finally {
        db.exec(inserted ? 'COMMIT' : 'ROLLBACK')
      }
    },

    async listMeetings() {
      return selectAllMeetings.all().map(toMeeting)
    },

    async listUpcomingMeetings(nowIso) {
      return selectUpcomingMeetings.all(nowIso).map(toUpcomingMeeting)
    },

    close() {
      db.close()
    },
  }
}
