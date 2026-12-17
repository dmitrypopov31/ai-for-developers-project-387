# syntax=docker/dockerfile:1

# ── Установка зависимостей и сборка фронтенда ────────────────────────────────
# Нужны dev-зависимости: typescript (tsc -b) и vite (vite build).
FROM node:24.19.0-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY packages/api/package.json packages/api/

RUN npm ci

COPY backend backend
COPY frontend frontend
COPY packages packages

# npm run build --workspace @call-calendar/frontend → tsc -b && vite build
RUN npm run build --workspace @call-calendar/frontend

# ── Production-зависимости для рантайма ──────────────────────────────────────
# Отдельный слой: в образ попадают только dependencies, без dev-зависимостей.
FROM node:24.19.0-slim AS production-deps

WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY packages/api/package.json packages/api/

RUN npm ci --omit=dev

# ── Production: рантайм бэкенда и собранный фронтенд ──────────────────────────
FROM node:24.19.0-slim

WORKDIR /app
ENV NODE_ENV=production

COPY --from=production-deps /app/node_modules node_modules
# "type": "module" из корневого package.json задаёт ESM для backend/src/*.ts
COPY package.json package.json
COPY backend/src backend/src
COPY --from=build /app/frontend/dist frontend/dist

# База — в подключённом томе (см. compose.yaml), раздача фронтенда — через STATIC_DIR
ENV DATABASE_PATH=/data/calendar.db \
    STATIC_DIR=/app/frontend/dist

RUN mkdir /data
# VOLUME не объявляем: Railway не пропускает инструкцию VOLUME на валидации,
# том подключается на стороне хостинга (Railway Volume / Docker volume в compose).

EXPOSE 8080

# Node 24 запускает TypeScript напрямую, без шага сборки бэкенда
CMD ["node", "backend/src/main.ts"]
