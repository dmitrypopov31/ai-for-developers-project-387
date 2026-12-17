// Собирает промпт аудита Lighthouse для .github/workflows/opencode-audit.yml.
//
// Читает исходный отчёт из $RUNNER_TEMP/lighthouse-report.json (вне рабочего
// дерева, в коммит не попадает), дистиллирует его до оценок и упавших
// аудитов и вместе с инструкцией записывает в файл промпта. Полный отчёт
// выкладывается артефактом прогона для человека; агенту передаются
// дистиллированные данные — скачивание артефактов ему недоступно.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'

const maxStringChars = 400
const maxItemsPerAudit = 5
const maxAudits = 20

function trim(text, limit = maxStringChars) {
  const value = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : ''
  return value.length > limit ? `${value.slice(0, limit)}…` : value
}

const report = JSON.parse(
  await readFile(join(process.env.RUNNER_TEMP, 'lighthouse-report.json'), 'utf8'),
)

const categories = Object.entries(report.categories ?? {}).map(([id, category]) => {
  const score = typeof category.score === 'number' ? category.score : null
  return `- ${id}: ${score === null ? 'без оценки' : score.toFixed(2)}`
})

const audits = Object.values(report.audits ?? {})
  .filter((audit) => typeof audit.score === 'number' && audit.score < 0.9)
  .sort((a, b) => (a.score ?? 1) - (b.score ?? 1))
  .slice(0, maxAudits)
  .map((audit) => {
    const items = Array.isArray(audit.details?.items) ? audit.details.items : []
    const itemLines = items
      .slice(0, maxItemsPerAudit)
      .map((item) => {
        const label = trim(item.node?.snippet ?? item.node?.selector ?? item.url ?? JSON.stringify(item))
        return `    - ${label}`
      })
      .join('\n')
    return [
      `### ${audit.id} (score ${audit.score?.toFixed(2)}) — ${trim(audit.title, 120)}`,
      trim(audit.explanation ?? audit.description ?? ''),
      itemLines.length > 0 ? itemLines : '',
    ]
      .filter((line) => line.length > 0)
      .join('\n')
  })

const instruction = [
  'Ты — CI-агент регулярного аудита Lighthouse страницы записи календаря звонков. Разбери отчёт ниже.',
  '',
  'Порядок разбора:',
  '1. Определи, есть ли конкретная находка: упавшие аудиты (score < 0.9) и их данные. Если все категории ≥ 0.90 и упавших аудитов нет — находок нет.',
  '2. Для каждой находки используй стабильный идентификатор вида `audit:<путь страницы>#<id аудита Lighthouse>` (например, `audit:/booking#color-contrast`). Он одинаков для повторных замеров той же проблемы.',
  '3. Дедупликация: прежде чем создавать issue, поищи существующее по маркеру — `gh issue list --state all --search "<маркер>"`. Если issue уже есть, копию не создавай; если появились новые данные по той же проблеме — добавь комментарий к существующему issue.',
  '4. Новую проблему оформи отдельным issue через встроенный GITHUB_TOKEN:',
  '   - заголовок: короткое имя проблемы;',
  '   - тело: адрес проверки, проблема, предлагаемое действие, данные из отчёта (оценки, упавшие аудиты), ссылка на прогон, строка `Идентификатор дедупликации: audit:<путь>#<аудит>`;',
  '   - метка `needs-triage`: решение об имплементации остаётся человеку.',
  '5. Краткий вывод прогона опубликуй комментарием в журнале аудитов (issue #JOURNAL): адрес проверки, вердикт, что создано или найдено. Сначала прочитай последние комментарии журнала (`gh issue view <номер> --json comments`): если твой вывод повторяет предыдущий (тот же вердикт и те же идентификаторы, новых данных нет) — комментарий-дубликат не публикуй.',
  '6. Учебный режим (TRAINING=true) включён ТОЛЬКО для проверки конвейера: оформи одну учебную находку как отдельный issue — заголовок с префиксом «[учебный]», метка `training`, в теле явно укажи, что находка учебная и служит проверкой конвейера аудита, продуктовое решение не требуется. Дедупликация обязательна и здесь: повторный учебный прогон не должен создавать второй issue и дублировать комментарий в журнале.',
  '',
  'Ограничения: не более трёх issue за прогон; код не меняй; реализации не выполняй — решение за человеком.',
].join('\n')

const context = [
  '',
  '## Контекст прогона',
  '',
  `- Проверенный адрес: ${process.env.AUDIT_URL ?? 'неизвестен'}`,
  `- Коммит: ${process.env.GITHUB_SHA ?? 'неизвестен'}`,
  `- Прогон: ${process.env.RUN_URL ?? ''}`,
  `- Полный исходный отчёт выложен артефактом ${process.env.ARTIFACT_NAME ?? 'lighthouse-report'} для человека; скачивание артефакта тебе недоступно — разбор ведётся по данным ниже.`,
  `- Учебный режим: ${process.env.TRAINING === 'true' ? 'да' : 'нет'}`,
  '',
  '## Дистиллированный отчёт Lighthouse',
  '',
  '### Оценки по категориям',
  ...categories,
  '',
  '### Упавшие аудиты (score < 0.90)',
  audits.length > 0 ? audits.join('\n\n') : '(упавших аудитов нет)',
  '',
].join('\n')

const instructionFinal = instruction.replaceAll('#JOURNAL', process.env.JOURNAL_ISSUE ?? '')
const prompt = `${instructionFinal}\n${context}\n`
await writeFile(join(process.env.RUNNER_TEMP, 'opencode-audit-prompt.md'), prompt, 'utf8')
console.log(
  `Промпт аудита (${prompt.length} символов, упавших аудитов: ${audits.length}) записан в $RUNNER_TEMP/opencode-audit-prompt.md`,
)
