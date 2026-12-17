import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildServer } from '../src/server'
import { createSqliteStore } from '../src/store'

/** Мини-«сборка» фронтенда: index.html и один файл ассета, как из `vite build`. */
const distDir = mkdtempSync(join(tmpdir(), 'call-calendar-dist-'))
writeFileSync(join(distDir, 'index.html'), '<!doctype html><title>Календарь звонков</title>')
mkdirSync(join(distDir, 'assets'))
writeFileSync(join(distDir, 'assets', 'app.js'), 'console.log("calendar")')

process.env.STATIC_DIR = distDir

const staticServer = buildServer({
  store: createSqliteStore(join(mkdtempSync(join(tmpdir(), 'call-calendar-static-')), 'calendar.db')),
  now: () => new Date('2026-12-14T12:00:00.000Z'),
})

delete process.env.STATIC_DIR

describe('раздача собранного фронтенда при заданном STATIC_DIR', () => {
  let baseUrl = ''

  beforeAll(async () => {
    baseUrl = await staticServer.listen({ port: 0, host: '127.0.0.1' })
  })

  afterAll(async () => {
    await staticServer.close()
    rmSync(distDir, { recursive: true, force: true })
  })

  it('отдаёт index.html по корневому пути', async () => {
    const response = await fetch(`${baseUrl}/`)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(await response.text()).toContain('Календарь звонков')
  })

  it('отдаёт файлы ассетов из каталога сборки', async () => {
    const response = await fetch(`${baseUrl}/assets/app.js`)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('console.log("calendar")')
  })

  it('отдаёт index.html вместо SPA-маршрута — клиентский роутинг работает в контейнере', async () => {
    const response = await fetch(`${baseUrl}/booking`)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(await response.text()).toContain('Календарь звонков')
  })

  it('незнакомый путь /api остаётся JSON-ошибкой, а не index.html', async () => {
    const response = await fetch(`${baseUrl}/api/nope`)

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(await response.json()).toEqual({ message: 'Не найдено' })
  })
})

describe('без STATIC_DIR бэкенд не раздаёт статику', () => {
  const plainServer = buildServer({
    store: createSqliteStore(join(mkdtempSync(join(tmpdir(), 'call-calendar-plain-')), 'calendar.db')),
    now: () => new Date('2026-12-14T12:00:00.000Z'),
  })

  afterAll(async () => {
    await plainServer.close()
  })

  it('GET / возвращает 404, как до появления раздачи', async () => {
    const baseUrl = await plainServer.listen({ port: 0, host: '127.0.0.1' })
    const response = await fetch(`${baseUrl}/`)

    expect(response.status).toBe(404)
  })
})
