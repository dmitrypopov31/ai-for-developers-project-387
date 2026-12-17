// Счётчик допущенных попыток интерактивного /oc на PR:
// .github/workflows/opencode.yml, шаг «Budget check».
//
// Бюджет — 3 попытки на PR суммарно для общих (issue_comment) и построчных
// (pull_request_review_comment) комментариев. Состояние хранится в истории
// Actions workflow opencode (прогоны помечены run-name вида oc-<номер>-<id>)
// — её AGENT_GITHUB_TOKEN переписать не может. Скрипт читает историю
// встроенным GITHUB_TOKEN (право actions: read) и проверяет лимит ДО
// вызова модели.
//
// Попыткой считается прогон, в котором шаг «Run OpenCode agent» не был
// пропущен — то есть модель запускалась или стартовала: успех, ошибка
// агента, отмена и тайм-аут всё равно расходуют попытку. Re-run учитывается
// через run_attempt: каждое повторное исполнение прогона расходует попытку.
//
// Выход (в $GITHUB_OUTPUT): consumed — уже израсходовано, exhausted —
// 'true', если бюджет исчерпан и модель запускать нельзя.

import { appendFile } from 'node:fs/promises'
import process from 'node:process'

const allowedAttempts = 3
const agentStepName = 'Run OpenCode agent'

const repo = process.env.GITHUB_REPOSITORY
const prNumber = process.env.PR_NUMBER
const currentRunId = Number(process.env.GITHUB_RUN_ID)
const currentAttempt = Number(process.env.GITHUB_RUN_ATTEMPT ?? '1')
const marker = `oc-${prNumber}-`

const headers = {
  accept: 'application/vnd.github+json',
  authorization: `Bearer ${process.env.GH_TOKEN}`,
  'user-agent': 'opencode-budget',
}

if (!repo || !prNumber || !process.env.GH_TOKEN || !currentRunId) {
  console.error('Нужны переменные окружения GITHUB_REPOSITORY, PR_NUMBER, GH_TOKEN, GITHUB_RUN_ID')
  process.exit(1)
}

async function fetchJson(url) {
  const response = await fetch(url, { headers })
  if (!response.ok) {
    throw new Error(`Не удалось получить ${url}: HTTP ${response.status}`)
  }
  return response.json()
}

const runsData = await fetchJson(
  `https://api.github.com/repos/${repo}/actions/workflows/opencode.yml/runs?per_page=100`,
)
const runs = runsData.workflow_runs ?? []

let consumed = currentAttempt - 1
let inspected = 0

for (const run of runs) {
  if (typeof run.name !== 'string' || !run.name.startsWith(marker)) continue
  if (run.id === currentRunId) continue
  inspected++
  const jobs = (await fetchJson(`https://api.github.com/repos/${repo}/actions/runs/${run.id}/jobs`)).jobs ?? []
  const steps = jobs.flatMap((job) => job.steps ?? [])
  const agentStep = steps.find((step) => step.name === agentStepName)
  // Шаг существует и не «пропущен» — модель запускалась или стартовала.
  if (agentStep && agentStep.conclusion !== 'skipped') {
    consumed += run.run_attempt ?? 1
  }
}

const exhausted = consumed >= allowedAttempts ? 'true' : 'false'
await appendFile(process.env.GITHUB_OUTPUT, `consumed=${consumed}\nexhausted=${exhausted}\n`, 'utf8')
console.log(
  `PR #${prNumber}: осмотрено прогонов ${inspected}, израсходовано ${consumed} из ${allowedAttempts} попыток /oc, исчерпан: ${exhausted}`,
)
