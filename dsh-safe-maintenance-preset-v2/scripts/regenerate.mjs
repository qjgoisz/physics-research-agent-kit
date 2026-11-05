#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const DSH_ROOT_CANDIDATES = [
  process.env.DSH_DIR,
  '/usr/lib/deepseek-harness/resources/app/dsh',
  '/home/debian/.npm-global/lib/node_modules/@deepseek-ai/dsh',
].filter(Boolean)
const DSH_ROOT = DSH_ROOT_CANDIDATES.find((path) => existsSync(join(path, 'node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml')))
const STANDARD = DSH_ROOT && join(DSH_ROOT, 'node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml')
const fail = (message) => { console.error(`ERROR: ${message}`); process.exit(1) }
const read = (path) => readFileSync(path, 'utf8')

if (!STANDARD) fail(`找不到当前 DSH 的 standard.patch.yml；请设置 DSH_DIR。已检查:\n  ${DSH_ROOT_CANDIDATES.join('\n  ')}`)

const preset = JSON.parse(read(join(ROOT, 'preset.json')))
if (!/^[a-z0-9][a-z0-9-]*$/.test(preset.id)) fail(`非法预设 id: ${preset.id}`)
for (const key of ['name', 'description', 'order']) if (preset[key] === undefined) fail(`preset.json 缺少 ${key}`)

const persona = read(join(ROOT, 'persona.md')).replace(/\n+$/, '')
if (/\{\{/.test(persona)) fail('persona.md 中不能出现 {{...}}，它会被 DSH 当作模板变量')
for (const required of ['Evidence before action', "User's maintenance boundaries", 'Configuration ownership', 'User-executed handover']) {
  if (!persona.includes(required)) fail(`persona.md 缺少关键段落: ${required}`)
}

const standard = read(STANDARD)
if (/\{\{\s*cwd\s*\}\}/.test(standard)) fail('standard 预设含未注册变量 {{cwd}}；请使用已移除该 suffix 的 DSH 标准预设。')
// DSH 0.2.2-rc.1 registers list_agents in the main module. Strip the
// obsolete standalone row even when regenerating from an older standard.
const inherited = standard.replace(
  /^( +)- id: tool-subagent-list-agents[ \t]*\r?\n\1  name: ['"]?@deepseek-ai\/dsh-tool-subagent-control\/list-agents['"]?[ \t]*\r?\n(?=\1- |\S|$)/gm,
  '',
)
if (inherited.includes('@deepseek-ai/dsh-tool-subagent-control/list-agents')) fail('standard 中的旧 list-agents 条目结构已变化，请检查后再生成。')
const lines = inherited.split(/\r?\n/)
const pluginKey = lines.findIndex((line) => line === '        plugins:')
if (pluginKey < 0) fail(`${STANDARD} 中找不到 plugins 列表`)
let rowsEnd = pluginKey + 1
while (rowsEnd < lines.length && (lines[rowsEnd] === '' || /^ {10,}\S/.test(lines[rowsEnd]))) rowsEnd++
while (rowsEnd > pluginKey + 1 && lines[rowsEnd - 1] === '') rowsEnd--
const rows = lines.slice(pluginKey + 1, rowsEnd).map((line) => line.startsWith('          ') ? line.slice(10) : line)
const prefixIndex = rows.findIndex((line) => /^ {4}prefix: /.test(line))
if (prefixIndex < 0) fail('当前 standard persona 行中找不到 prefix')
rows.splice(prefixIndex, 1, '    prefix: |-', ...persona.split('\n').map((line) => line ? `      ${line}` : ''))

const packageNames = [...new Set(rows
  .map((line) => /^\s*name:\s*['"]?(@[^'"]+)['"]?\s*$/.exec(line)?.[1])
  .filter(Boolean))]
const missing = packageNames.filter((name) => {
  const [scope, rest] = name.split('/')
  return !existsSync(join(DSH_ROOT, 'node_modules', scope, rest.split('/')[0]))
})
if (missing.length) fail(`当前 standard 引用但安装目录中缺失的包:\n  ${missing.join('\n  ')}`)

const out = [
  '# BEGIN dsh-safe-maintenance-preset-v2 — generated; do not edit inside this block',
  '# Generated from the current desktop preset-standard. Only the persona prefix is replaced.',
  '- insert:',
  `    - id: preset-${preset.id}`,
  "      name: '@deepseek-ai/dsh-agent-preset'",
  '      config:',
  `        id: ${preset.id}`,
  `        name: ${JSON.stringify(preset.name)}`,
  `        description: ${JSON.stringify(preset.description)}`,
  `        order: ${preset.order}`,
  '        plugins:',
  ...rows.map((row) => row ? `          ${row}` : ''),
  '# END dsh-safe-maintenance-preset-v2',
]

const bundle = join(ROOT, 'dist', 'bundle')
mkdirSync(bundle, { recursive: true })
writeFileSync(join(bundle, 'cordis.patch.yml'), `${out.join('\n')}\n`)
const version = JSON.parse(read(join(DSH_ROOT, 'node_modules/@deepseek-ai/dsh/package.json'))).version
// 兼容 0.2 系列（含预发布版本）；0.3 需要重新验证。
const range = '>=0.2.0-rc.2 <0.3.0-0'
writeFileSync(join(bundle, 'package.json'), JSON.stringify({
  name: '@local/dsh-safe-maintenance-preset-v2', version: '1.0.0', private: true,
  description: 'Locally generated DSH preset bundle',
  peerDependencies: { '@deepseek-ai/dsh': range },
  dsh: { engines: { dsh: range }, bundle: { patch: './cordis.patch.yml' } },
}, null, 2) + '\n')
console.log(`已生成 dist/bundle；继承 ${STANDARD}，适配 DSH ${version}。`)
