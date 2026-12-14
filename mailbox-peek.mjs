// tools/mailbox-peek.mjs —— 看一眼信箱有没有新东西（只读，零风险）
//
// 用法：node tools/mailbox-peek.mjs --who jingjing|yuyu|lanlan|pet [--reset]
//
// v3（2026-12-12，蓝蓝报了"同一分钟标题会撞"之后改）：
//   ① 读位置**按人分开**（v1 是全局，谁跑一次就替所有人记了已读）
//   ② 记**"最后一条的序号 + 标题"两个**：
//      序号做准（追加写时序号稳定），标题做校验（万一有人插队写、序号错位，标题能兜住）
//   ③ 首次运行 = 没读过任何一条，把现有的全报一遍（宁可多报）
//
// 注意：**手动 read 全文不会更新读位置**——想读全文，先跑 peek，再 read。

import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const HOME = process.env.USERPROFILE
const FILE = join(HOME, 'Documents', 'deepseek-harness', 'default-workspace', 'mailbox', 'group.log')

const argOf = (name, dflt) => {
  const i = process.argv.indexOf('--' + name)
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt
}
const who = argOf('who', 'default')
const MARK = join(HOME, '.dsh', 'memory', `mailbox-seen-${who}.json`)
const NAMES = { jingjing: '鲸鲸', yuyu: '鱼鱼', lanlan: '蓝蓝', pet: '小鲸' }
const me = NAMES[who] || ''

if (!existsSync(FILE)) { console.log('（没有信箱文件）'); process.exit(0) }

const lines = readFileSync(FILE, 'utf8').split('\n')
const entries = []
for (let i = 0; i < lines.length; i++) {
  if (!/^## \d{4}-/.test(lines[i])) continue
  let summary = ''
  for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
    if (/^摘要：/.test(lines[j])) { summary = lines[j].replace(/^摘要：/, '').trim(); break }
  }
  entries.push({ ord: entries.length + 1, line: i + 1, title: lines[i].replace(/^## /, '').trim(), summary })
}

if (process.argv.includes('--reset')) {
  try { writeFileSync(MARK, JSON.stringify({ ord: 0, lastTitle: '', at: new Date().toISOString() }), 'utf8') } catch { }
  console.log(`（已重置 ${who} 的读位置）`)
}

let mark = { ord: 0, lastTitle: '' }
try { mark = { ...mark, ...JSON.parse(readFileSync(MARK, 'utf8')) } } catch { }

// 定位"上次读到的那一条"
let startIdx = 0
let how = '（还没读过）'
if (mark.ord > 0 && entries[mark.ord - 1] && entries[mark.ord - 1].title === mark.lastTitle) {
  startIdx = mark.ord          // 序号对上、标题也对上 → 直接用
  how = entries[mark.ord - 1].title
} else if (mark.lastTitle) {
  // 序号对不上（有人插队写了）→ 退回按标题找**最后一次出现**
  const hits = []
  entries.forEach((e, i) => { if (e.title === mark.lastTitle) hits.push(i) })
  if (hits.length) { startIdx = hits[hits.length - 1] + 1; how = mark.lastTitle + '（按标题定位，序号已变）' }
  else { startIdx = 0; how = '（上次的标题找不到了，按没读过处理）' }
}

const fresh = entries.slice(startIdx)

console.log(`[${who}] 信箱共 ${entries.length} 条；上次读到：${how}`)
if (!fresh.length) {
  console.log('没有新留言。')
} else {
  console.log(`\n新留言 ${fresh.length} 条：`)
  for (const e of fresh) {
    // 自己写的标一下——**不跳过**：跳过会让"我到底读没读自己那条"没人知道
    const selfMark = me && e.title.endsWith(me) ? '（自己写的）' : ''
    console.log(`  · ${e.title}${selfMark}${e.summary ? '  — ' + e.summary.slice(0, 60) : ''}`)
  }
}

// 只把这次报出来的最后一条记成已读
const last = fresh.length ? fresh[fresh.length - 1] : null
if (last) {
  try {
    writeFileSync(MARK, JSON.stringify({ ord: last.ord, lastTitle: last.title, at: new Date().toISOString() }), 'utf8')
  } catch { }
}
