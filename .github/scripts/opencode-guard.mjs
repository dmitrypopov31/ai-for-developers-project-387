// Фильтр вызовов агента OpenCode для .github/workflows/opencode.yml.
//
// Читает событие GitHub из $GITHUB_EVENT_PATH и решает, запускать ли агента:
//   1. автор комментария — dmitrypopov31 и не бот;
//   2. комментарий начинается с /oc или /opencode (граница слова);
//   3. если комментарий на PR — голова PR принадлежит этому репозиторию,
//      вызовы из недоверенных fork игнорируются.
//
// Текст комментария передаётся дальше только как данные: он записывается
// в файл промпта и никогда не подставляется в команды оболочки.

import { appendFile, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'

const allowedLogin = 'dmitrypopov31'
const commandPattern = /^\/(?:oc|opencode)(?=\s|$)/u
const maxContextChars = 6000

function logSkip(reason) {
  console.log(`Skip: ${reason}`)
}

async function fetchPullRequest(repo, number) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'opencode-guard' }
  if (process.env.GITHUB_TOKEN) {
    headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`
  }
  const response = await fetch(`https://api.github.com/repos/${repo}/pulls/${number}`, { headers })
  if (!response.ok) {
    throw new Error(`Не удалось получить PR #${number}: HTTP ${response.status}`)
  }
  return response.json()
}

async function prepareRun(event, command, instruction) {
  const author = event.comment.user ?? {}
  const target = event.issue ?? event.pull_request ?? {}
  const number = target.number
  if (typeof number !== 'number') {
    throw new Error('В событии нет номера issue или PR')
  }
  const isPullRequest = Boolean(event.pull_request ?? target.pull_request)
  const repo = process.env.GITHUB_REPOSITORY

  let ref = ''
  if (isPullRequest) {
    const head = (await fetchPullRequest(repo, number)).head ?? {}
    const trusted = Boolean(head.repo) && head.repo.fork === false && head.repo.full_name === repo
    if (!trusted) {
      logSkip(`PR #${number} создан из недоверенного fork`)
      return null
    }
    ref = head.sha ?? ''
  }

  const contextBody = typeof target.body === 'string' ? target.body : ''
  const trimmedBody =
    contextBody.slice(0, maxContextChars) +
    (contextBody.length > maxContextChars ? '\n…(текст обрезан)' : '')
  const surfaceLabel = isPullRequest ? 'pull request' : 'issue'
  const prompt = [
    instruction,
    '',
    '## Контекст вызова',
    '',
    `Ты — CI-агент OpenCode. Тебя вызвали командой ${command} в комментарии к ${surfaceLabel} #${number} «${target.title ?? ''}».`,
    `- Репозиторий: ${repo}`,
    `- Автор вызова: @${author.login ?? 'неизвестен'}`,
    `- Ссылка: ${target.html_url ?? ''}`,
    '',
    '### Текст issue/PR',
    '',
    trimmedBody || '(пусто)',
    '',
  ].join('\n')
  await writeFile(join(process.env.RUNNER_TEMP, 'opencode-prompt.md'), prompt, 'utf8')

  return {
    should_run: 'true',
    surface: isPullRequest ? 'pr' : 'issue',
    number: String(number),
    ref,
  }
}

const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'))
const comment = event.comment ?? {}
const author = comment.user ?? {}
const body = typeof comment.body === 'string' ? comment.body : ''

let outputs = { should_run: 'false' }
let failed = false

try {
  if (author.type === 'Bot') {
    logSkip('автор комментария — бот')
  } else if (author.login !== allowedLogin) {
    logSkip(`автор комментария ${author.login ?? 'неизвестен'} — не ${allowedLogin}`)
  } else {
    const command = body.match(commandPattern)
    if (!command) {
      logSkip('комментарий не начинается с /oc или /opencode')
    } else {
      const instruction = body.slice(command[0].length).trim()
      if (instruction.length === 0) {
        logSkip('после команды нет текста задания')
      } else {
        outputs = (await prepareRun(event, command[0], instruction)) ?? { should_run: 'false' }
      }
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  outputs = { should_run: 'false' }
  failed = true
}

const lines = Object.entries(outputs).map(([key, value]) => `${key}=${value}`)
await appendFile(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`, 'utf8')
console.log(`Guard result: ${JSON.stringify(outputs)}`)
if (failed) {
  process.exitCode = 1
}
