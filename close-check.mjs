#!/usr/bin/env node
// close-check —— 收尾前跑的一条命令（第 44 包，2026-12-26，蓝蓝提）
// 用法：node tools\close-check.mjs [--who jingjing] [--date 2026-12-26]
// 一屏、只读、不写。看今天：browse-log / keep-me / decisions / 信箱读到哪。

import { readFileSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const WS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MEM = path.join(os.homedir(), '.dsh', 'memory')
const TZ = 'Asia/Seoul'
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const localDate = () => dateFmt.format(new Date())
const WHO = { jingjing: '鲸鲸', yuyu: '鱼鱼', lanlan: '蓝蓝', pet: '小鲸', 鲸鲸: '鲸鲸', 鱼鱼: '鱼鱼', 蓝蓝: '蓝蓝', 小鲸: '小鲸' }

const args = process.argv.slice(2)
let who = 'jingjing'
let date = localDate()
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--who') who = args[++i] || 'jingjing'
  if (args[i] === '--date') date = args[++i] || date
}
const name = WHO[who] || who

const read = (p) => { try { return readFileSync(p, 'utf8') } catch { return null } }
const mmdd = (d) => d.slice(5)

function sections(text) {
  const out = {}
  if (!text) return out
  let cur = null
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^## (\d{4}-\d{2}-\d{2})\s*·\s*(.+?)\s*$/)
    if (m) { cur = m[1] + '|' + m[2]; out[cur] = out[cur] || { date: m[1], who: m[2], items: [] }; continue }
    if (/^## /.test(line)) { cur = null; continue }
    if (cur && /^- /.test(line)) out[cur].items.push(line.slice(2).trim())
  }
  return out
}

const browse = { ...sections(read(path.join(WS, 'browse-log.md'))), ...sections(read(path.join(MEM, 'browse-log-pet.md'))) }
const keep = sections(read(path.join(MEM, 'keep-me.md')))

function findSection(map, date, name) {
  for (const v of Object.values(map)) if (v.date === date && v.who === name) return v
  return null
}
function latestFor(map, name) {
  const list = Object.values(map).filter((v) => v.who === name).sort((a, b) => b.date.localeCompare(a.date))
  return list[0] || null
}

const out = []
out.push(`[close-check] ${date} · ${name}`)

// 1. browse-log
const bToday = findSection(browse, date, name)
if (bToday) out.push(`- browse-log 今天：有（${bToday.items.length} 条）`)
else {
  const lb = latestFor(browse, name)
  out.push(`- browse-log 今天：没有（${name} 最近一次：${lb ? lb.date : '从没有过'}）`)
}

// 2. keep-me
const kToday = findSection(keep, date, name)
if (kToday) out.push('- keep-me 今天：有')
else out.push('- keep-me 今天：没有（空着也算——只是要看得见）')

// 3. decisions + journal [收尾]
const decText = read(path.join(MEM, 'decisions.md')) || ''
const decDates = new Set()
for (const line of decText.split(/\r?\n/)) {
  let m = line.match(/^## (\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2})? · /)
  if (m) decDates.add(m[1])
  m = line.match(/^- \*\*(\d{4}-\d{2}-\d{2}) /)
  if (m) decDates.add(m[1])
}
const decToday = decDates.has(date)
const jl = (read(path.join(MEM, 'journal.log')) || '').split(/\r?\n/)
const closingsToday = []
for (const line of jl) {
  const m = line.match(/^\[([^\]]+)\] \[收尾\] (.*)$/)
  if (!m) continue
  const d = dateFmt.format(new Date(m[1]))
  if (d === date) closingsToday.push(m[2].trim())
}
const KW = /纠正|被纠正|改口|被推翻|被指出|说错/
const correctedMention = closingsToday.some((t) => KW.test(t))
out.push(`- decisions 今天：${decToday ? '有' : '没有'}`)
if (correctedMention && !decToday) {
  out.push('  ⚠ 今天 journal 的 [收尾] 里提到「纠正」，decisions 今天却没有条目——可能漏记')
} else if (correctedMention) {
  out.push('  （收尾里提到「纠正」，decisions 有今天的条目）')
} else {
  out.push('  （今天收尾里没提到「纠正」）')
}

// 4. 信箱
const seenP = path.join(MEM, `mailbox-seen-${who}.json`)
let seen = null
try { seen = JSON.parse(read(seenP) || 'null') } catch { seen = null }
const mbText = read(path.join(WS, 'mailbox', 'group.log')) || ''
const totalMb = (mbText.match(/^## \d{4}-\d{2}-\d{2} /gm) || []).length
if (seen) {
  const unread = Math.max(0, totalMb - (Number(seen.ord) || 0))
  out.push(`- 信箱：读到第 ${seen.ord} 条（总 ${totalMb}${unread ? `，还有 ${unread} 条没读` : ''}）· 最后一条 ${seen.lastTitle || '（无）'}`)
} else {
  out.push(`- 信箱：没有 mailbox-seen-${who}.json（还没读过？总共 ${totalMb} 条）`)
}

console.log(out.join('\n'))
