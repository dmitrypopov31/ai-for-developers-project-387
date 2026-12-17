// Общая сцена e2e-дымa: фиксированное «сейчас» и адреса поднятых серверов.
// То же время, что и в компонентных тестах Страницы записи, —
// окно записи: с 2026-12-15 по 2026-12-28.

export const FIXED_NOW = '2026-12-14T12:00:00.000Z'

export const BACKEND_PORT = 8188
export const FRONTEND_PORT = 4173

export const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`
export const FRONTEND_URL = `http://127.0.0.1:${FRONTEND_PORT}`
