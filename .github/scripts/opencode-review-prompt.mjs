// Собирает промпт авторевью для .github/workflows/opencode-review.yml.
//
// Читает событие GitHub из $GITHUB_EVENT_PATH и записывает инструкцию
// ревьюера вместе с описанием PR в файл промпта. Текст PR передаётся
// агенту только как данные: он записывается в файл и никогда не
// подставляется в команды оболочки.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'

const maxContextChars = 6000

const instruction = [
  'Ты — независимый ревьюер календаря звонков. Сверь PR с критериями ревью REVIEW.md в корне репозитория.',
  '',
  'Порядок разбора:',
  '1. Прочитай REVIEW.md — это главные критерии: доменные правила бронирования, контракт и генерация, хранилище, тесты, описание PR.',
  '2. Прочитай описание PR ниже и найди ссылки на обращение, спецификацию, тикеты и подтверждение человека. Прочитай их содержимое (например, `gh issue view <номер>`).',
  '3. Прочитай diff: `gh pr diff <номер PR>`.',
  '4. Проверь доступный CI для head SHA: `gh pr checks <номер PR>`, при необходимости `gh run list --commit <head SHA>`.',
  '5. При повторном ревью прочитай предыдущие комментарии к PR (`gh pr view <номер> --json comments`) и не поднимай заново уже разобранные или исправленные замечания — вместо этого отметь, что они закрыты.',
  '',
  'Формат ответа:',
  '- Для каждого замечания: файл, строка, условия (при каких вводах или сценариях проявляется) и последствия.',
  '- Отдельно перечисли, какие критерии REVIEW.md удалось проверить по CI и diff, а какие недоступны.',
  '- Если по критериям проблем нет, напиши это явно и коротко.',
  '- Не изменяй код и не публикуй комментарии сам: итоговый текст опубликует воркфлоу.',
].join('\n')

const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'))
const pr = event.pull_request ?? {}
const author = pr.user ?? {}
const body = typeof pr.body === 'string' ? pr.body : ''
const trimmedBody =
  body.slice(0, maxContextChars) +
  (body.length > maxContextChars ? '\n…(текст обрезан)' : '')

const prompt = [
  instruction,
  '',
  '## Контекст вызова',
  '',
  `PR #${pr.number} «${pr.title ?? ''}» (событие ${event.action}).`,
  `- Репозиторий: ${process.env.GITHUB_REPOSITORY}`,
  `- Автор: @${author.login ?? 'неизвестен'}`,
  `- Ветка: ${pr.head?.ref ?? ''}`,
  `- Head SHA: ${pr.head?.sha ?? ''}`,
  `- Ссылка: ${pr.html_url ?? ''}`,
  '',
  '### Описание PR',
  '',
  trimmedBody || '(пусто)',
  '',
].join('\n')

await writeFile(join(process.env.RUNNER_TEMP, 'opencode-review-prompt.md'), prompt, 'utf8')
console.log(`Промпт ревью (${prompt.length} символов) записан в $RUNNER_TEMP/opencode-review-prompt.md`)
