# Календарь звонков (продолжение)

- `backend/` — API на Fastify. `frontend/` — React и Vite. При локальном запуске Vite проксирует `/api` в Fastify.
- Контракт API хранится в `backend/tsp/`. После правок запусти `mise run generate` и включи результат из `backend/openapi/` и `packages/api/src/` в коммит. Правки вноси в исходный контракт и настройки генерации.

## Команды

- Установка окружения и зависимостей описана в [README.md](README.md#установка).
- Запуск в отдельных терминалах — `mise exec -- npm run dev:backend` и `mise exec -- npm run dev:frontend`.
- Линтер — `mise run lint`. Тесты — `mise run test`. Сборка фронтенда — `mise exec -- npm run build`.
- Полный прогон локально и в GitHub Actions — `mise run check`.

## Правила

- Сообщения коммитов оформляй по Conventional Commits, например `feat: add booking calendar` или `fix: reject overlapping bookings`.
- Коммит реализации ссылается на тикет, который он закрывает, например `feat: запись на свободный слот (#12)`. GitHub превращает номер в ссылку, и по истории видно, какой коммит какую задачу делал.
- Сохраняй `.github/workflows/hexlet-check.yml` в исходном виде. Проверки проекта настраивай в `.github/workflows/check.yml`.

## Agent skills

### Issue tracker

Текущие тикеты и спецификации ведутся в [GitHub Issues репозитория `dmitrypopov31/ai-for-developers-project-387`](https://github.com/dmitrypopov31/ai-for-developers-project-387/issues). Правила работы с трекером и ссылки на связанные решения первого проекта собраны в [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md).

В первом репозитории остаются [исходная спецификация записи на звонок](https://github.com/dmitrypopov31/ai-for-developers-project-386/issues/7) и [карта решений](https://github.com/dmitrypopov31/ai-for-developers-project-386/issues/1).

### Triage labels

Метки триажа — пять канонических ролей с именами по умолчанию: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. См. `docs/agents/triage-labels.md`.

### Domain docs

Single-context: словарь — `GLOSSARY.md` в корне репозитория, архитектурные решения (ADR) — в `docs/adr/`. См. `docs/agents/domain.md`.
