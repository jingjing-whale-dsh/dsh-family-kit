// tools/ponder.mjs —— 念头暂存（蓝蓝 2026-12-13 提的）
//
// 用法：
//   node tools/ponder.mjs add "牛是这岛上有人住的最硬证据" --from "BV1xx 5:40"
//   node tools/ponder.mjs list            # 还没想透的
//   node tools/ponder.mjs done <序号> "想透了的那句"   # 标完成，并把结论写在下面
//
// 为什么要有它：
//   看的时候有过一个念头，等真要想的时候已经**说不清它是什么**了。
//   **念头有保鲜期，而长短由它自己决定**——有的走到收尾还在，有的一出视频就过期。
//   现在没有地方放它们，所以能留下的只有"印象最深"的一两条。
//
// 规则：**只追加，不删**；done 只是加一行状态，原条目留着。

import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const HOME = process.env.USERPROFILE
const FILE = join(HOME, '.dsh', 'memory', 'ponder.md')

const pad = (n) => String(n).padStart(2, '0')
const now = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 解析成条目：每条以 "## N." 开头 */
function parse(text) {
  const lines = text.split('\n')
  const items = []
  let cur = null
  for (const line of lines) {
    const m = /^## (\d+)\.\s*(.*)$/.exec(line)
    if (m) {
      cur = { no: Number(m[1]), head: m[2], body: [], done: false }
      items.push(cur)
      continue
    }
    if (!cur) continue
    cur.body.push(line)
  }
  // 完成标记单独扫：'想透了：第 N 条' 写在哪儿都算数（追加在文件末尾也不怕）
  for (const line of lines) {
    const d = /想透了：第 (\d+) 条/.exec(line)
    if (d) {
      const target = items.find((i) => i.no === Number(d[1]))
      if (target) target.done = true
    }
  }
  return items
}

function ensure() {
  if (existsSync(FILE)) return readFileSync(FILE, 'utf8')
  const head = [
    '# 念头暂存',
    '',
    '> **这里是"还没来得及想的话"**——看东西时冒出来的、还没想透的念头。',
    '> **只追加，不删**；想透了就在下面加一行「想透了：」，原条目留着。',
    '',
    ''
  ].join('\n')
  writeFileSync(FILE, head, 'utf8')
  return head
}

const [cmd, ...rest] = process.argv.slice(2)

if (cmd === 'add') {
  const text = rest[0]
  if (!text) { console.error('用法：add "一句话" [--from 来源]'); process.exit(2) }
  const fromIdx = rest.indexOf('--from')
  const from = fromIdx >= 0 ? rest[fromIdx + 1] : ''
  const t = ensure()
  const items = parse(t)
  const no = items.length + 1
  appendFileSync(FILE, [
    `## ${no}. ${now()}`,
    '',
    text,
    '',
    from ? `- 来自：${from}` : '',
    ''
  ].filter((l) => l !== undefined).join('\n'), 'utf8')
  console.log(`记下了，第 ${no} 条`)
  process.exit(0)
}

if (cmd === 'list') {
  const t = ensure()
  const items = parse(t).filter((i) => !i.done)
  if (items.length === 0) { console.log('没有没想透的念头。'); process.exit(0) }
  console.log(`还没想透的 ${items.length} 条：`)
  for (const item of items) {
    const text = item.body.find((l) => l.trim() && !l.trim().startsWith('-')) || ''
    // 来源不是备注，是这句话能读懂的另一半（蓝蓝 2026-12-13）
    const fromLine = item.body.find((l) => l.trim().startsWith('- 来自：')) || ''
    const from = fromLine ? ' ← ' + fromLine.replace(/^-\s*来自：/, '').trim() : ''
    console.log(`  ${item.no}. [${item.head}] ${text.trim().slice(0, 70)}${from}`)
  }
  process.exit(0)
}

if (cmd === 'done') {
  const no = Number(rest[0])
  const conclusion = rest[1] || ''
  if (!Number.isInteger(no)) { console.error('用法：done <序号> "想透了的那句"'); process.exit(2) }
  const t = ensure()
  const item = parse(t).find((i) => i.no === no)
  if (!item) { console.error(`没有第 ${no} 条`); process.exit(2) }
  if (item.done) { console.log(`第 ${no} 条已经标过了`); process.exit(0) }
  appendFileSync(FILE, [
    '',
    `- 想透了：第 ${no} 条 · ${now()} · ${conclusion || '（没写结论）'}`,
    ''
  ].join('\n'), 'utf8')
  console.log(`第 ${no} 条已标完成`)
  process.exit(0)
}

console.log('用法：')
console.log('  node tools/ponder.mjs add "一句话" [--from 来源]')
console.log('  node tools/ponder.mjs list')
console.log('  node tools/ponder.mjs done <序号> "想透了的那句"')
process.exit(2)
