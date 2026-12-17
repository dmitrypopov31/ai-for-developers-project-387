import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildServer } from '../backend/src/server.ts'
import { createSqliteStore } from '../backend/src/store.ts'
import { BACKEND_PORT, FIXED_NOW } from './fixed-clock.ts'

// Бутстрап реального бэкенда для e2e-сцены: чистая временная база
// и фиксированные часы — границы окна и Слоты не зависят от момента запуска.
// Запускается конфигом Playwright как webServer.
const now = new Date(process.env.E2E_NOW ?? FIXED_NOW)
const databaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'call-calendar-e2e-'))
const store = createSqliteStore(path.join(databaseDir, 'calendar.db'))

const server = buildServer({ store, now: () => now })
await server.listen({ port: BACKEND_PORT, host: '127.0.0.1' })
