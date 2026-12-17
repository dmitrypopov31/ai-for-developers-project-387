import { buildServer } from './server.ts'

const server = buildServer()

const DEFAULT_PORT = 8080

/** Порт из окружения PORT (так хостинги сообщают свой порт), по умолчанию 8080. */
const resolvePort = (): number => {
  const raw = process.env.PORT
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_PORT
  }
  const port = Number(raw)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    server.log.warn(`Некорректный PORT="${raw}", использую ${DEFAULT_PORT}`)
    return DEFAULT_PORT
  }
  return port
}

const start = async () => {
  try {
    const port = resolvePort()
    await server.listen({ port, host: '0.0.0.0' })
  } catch (err) {
    server.log.error(err)
    process.exit(1)
  }
}

start()
