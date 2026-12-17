// Извлекает итоговый текст агента из JSONL-вывода команды
// `opencode run --format json` и собирает тело комментария-ответа.
//
// Использование: node opencode-answer.mjs <вход.jsonl> <выход.md>
//
// Любая ошибка в выводе (событие type: "error"), нераспарсенная строка
// или отсутствие текста завершают скрипт с ошибкой — прогон упадёт.

import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'

function fail(message) {
  console.error(message)
  process.exitCode = 1
  return null
}

function parseAnswer(raw) {
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  const texts = []
  const errors = []

  for (const line of lines) {
    let entry
    try {
      entry = JSON.parse(line)
    } catch {
      return fail(`Нераспарсенная строка JSON-вывода: ${line.slice(0, 200)}`)
    }
    if (entry.type === 'error') {
      const message = entry.error?.data?.message ?? entry.error?.name ?? JSON.stringify(entry)
      errors.push(String(message).slice(0, 300))
    }
    if (entry.type === 'text' && typeof entry.part?.text === 'string') {
      texts.push(entry.part.text)
    }
  }

  if (errors.length > 0) {
    return fail(`Агент сообщил об ошибках: ${errors.join('; ')}`)
  }

  const answer = texts.join('\n\n').trim()
  if (answer.length === 0) {
    return fail('JSON-вывод не содержит текста ответа')
  }
  return answer
}

const [inputPath, outputPath] = process.argv.slice(2)
if (!inputPath || !outputPath) {
  console.error('Использование: node opencode-answer.mjs <вход.jsonl> <выход.md>')
  process.exitCode = 1
} else {
  const raw = await readFile(inputPath, 'utf8')
  const answer = parseAnswer(raw)
  if (answer !== null) {
    const model = process.env.OPENCODE_MODEL ?? 'opencode/deepseek-v4.1-flash'
    const runUrl = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
    const body = [
      `### Ответ OpenCode · модель ${model}`,
      '',
      answer,
      '',
      '---',
      `Прогон: ${runUrl}`,
      '',
    ].join('\n')
    await writeFile(outputPath, body, 'utf8')
    console.log(`Итоговый текст ответа (${answer.length} символов) записан в ${outputPath}`)
  }
}
