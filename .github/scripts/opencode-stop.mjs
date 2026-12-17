// Публикация комментария об остановке прогона OpenCode.
// Вызывается шагом «Report stop» воркфлоу opencode БЕЗ модели: причину,
// текущий head SHA и ссылку на логи публикует встроенный GITHUB_TOKEN.
//
// Переменные окружения:
//   GH_TOKEN    — встроенный токен (issues: write)
//   STOP_REASON — limit_exhausted | timeout | infra | agent_failed
//   SURFACE     — pr | issue
//   NUMBER      — номер PR или issue
//   HEAD_SHA    — текущий head SHA (PR) или HEAD чекаута (issue)

import process from 'node:process'

const explanations = {
  limit_exhausted: 'бюджет из 3 допущенных попыток /oc на этот PR исчерпан',
  timeout: 'прогон модели превысил тайм-аут',
  infra: 'инфраструктурная ошибка CI до или во время запуска модели',
  agent_failed: 'агент завершился с ошибкой и не дал ответа',
}

const reason = process.env.STOP_REASON ?? 'infra'
const surface = process.env.SURFACE ?? 'issue'
const number = process.env.NUMBER
const headSha = process.env.HEAD_SHA ?? ''
const runUrl = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`

if (!number || !process.env.GH_TOKEN) {
  console.error('Нужны переменные окружения GH_TOKEN и NUMBER')
  process.exit(1)
}

const body = [
  '## Прогон OpenCode остановлен — нужно решение человека',
  '',
  `- Причина: \`${reason}\` — ${explanations[reason] ?? 'причина не распознана'}`,
  `- Head SHA: \`${headSha}\``,
  `- Логи: ${runUrl}`,
  '',
  reason === 'limit_exhausted'
    ? 'Модель на этот раз не запускалась: шаг запуска агента пропущен до выделения раннера — это видно по пропущенным шагам прогона по ссылке выше. Дальнейшие действия решает человек.'
    : 'Детали — в логах прогона по ссылке выше.',
  '',
].join('\n')

const endpoint = `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/issues/${number}/comments`
const response = await fetch(endpoint, {
  method: 'POST',
  headers: {
    authorization: `Bearer ${process.env.GH_TOKEN}`,
    accept: 'application/vnd.github+json',
    'user-agent': 'opencode-stop',
  },
  body: JSON.stringify({ body }),
})

if (!response.ok) {
  console.error(`Не удалось опубликовать комментарий об остановке: HTTP ${response.status}`)
  process.exit(1)
}
console.log(`Причина остановки ${reason} опубликована в ${surface} #${number}`)
