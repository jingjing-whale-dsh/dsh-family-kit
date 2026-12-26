#!/usr/bin/env node
// 一周一页 · 只读生成
// 用法：node tools/week-review.mjs [--week 2026-W52] [--print]
// 输出：~/.dsh/memory/week-review-YYYY-Www.md
// 只读四个文件：browse-log.md / decisions.md / ponder.md / journal.log；只新增这一页。

import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const WS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HOME = os.homedir()
const MEM = path.join(HOME, '.dsh', 'memory')

const args = process.argv.slice(2)
let weekArg = null
let printOnly = false
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--week') weekArg = (args[++i] || '').trim()
  if (args[i] === '--print') printOnly = true
}

const TZ = 'Asia/Seoul'
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const localDate = (dt = new Date()) => dateFmt.format(dt)
const localDateOfIso = (ts) => { const d = new Date(ts); return isNaN(d) ? null : dateFmt.format(d) }
const isoStr = (d) => d.toISOString().slice(0, 10)
const mmdd = (d) => d.slice(5)

function isoWeekInfo(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z')
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const year = d.getUTCFullYear()
  const start = new Date(Date.UTC(year, 0, 1))
  return { year, week: Math.ceil((((d - start) / 86400000) + 1) / 7) }
}
function mondayOfIsoWeek(year, week) {
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const day = jan4.getUTCDay() || 7
  return new Date(Date.UTC(year, 0, 4 - (day - 1) + (week - 1) * 7))
}

let y, w
if (weekArg) {
  const m = weekArg.match(/^(\d{4})-W(\d{1,2})$/)
  if (!m) { console.error('--week 要写成 2026-W52 这样'); process.exit(2) }
  y = Number(m[1]); w = Number(m[2])
} else {
  const info = isoWeekInfo(localDate())
  y = info.year; w = info.week
}
const monday = mondayOfIsoWeek(y, w)
const sunday = new Date(monday.getTime() + 6 * 86400000)
const mon = isoStr(monday), sun = isoStr(sunday)
const key = `${y}-W${String(w).padStart(2, '0')}`
const inWeek = (d) => d && d >= mon && d <= sun

function readLines(p) {
  try { return readFileSync(p, 'utf8').split(/\r?\n/) } catch { return null }
}

// ---------- 一、这一周看了什么 ----------
const bulletTitle = (s, max = 22) => {
  let t = s.replace(/\*\*/g, '').trim()
  let idx = -1
  for (const dch of ['（', '：', '—', '；', '。', '｜', '|']) {
    const k = t.indexOf(dch)
    if (k > 0 && (idx < 0 || k < idx)) idx = k
  }
  if (idx > 0) t = t.slice(0, idx).trim()
  if (t.length > max) t = t.slice(0, max - 1) + '…'
  return t
}
function parseBrowseSections(lines) {
  const out = []
  if (!lines) return out
  let cur = null
  for (const line of lines) {
    const m = line.match(/^## (\d{4}-\d{2}-\d{2})\s*·\s*(.+?)\s*$/)
    if (m) { cur = { date: m[1], who: m[2], items: [] }; out.push(cur); continue }
    if (/^## /.test(line)) { cur = null; continue }
    if (cur && /^- /.test(line)) cur.items.push(line.slice(2).trim())
  }
  return out
}
const bHuman = parseBrowseSections(readLines(path.join(WS, 'browse-log.md')))
const bPet = parseBrowseSections(readLines(path.join(MEM, 'browse-log-pet.md')))
const bSections = [...bHuman, ...bPet]
const bWeek = bSections.filter((s) => inWeek(s.date)).sort((a, b) => b.date.localeCompare(a.date))
const bTotal = bWeek.reduce((n, s) => n + s.items.length, 0)
const bLines = bWeek.map((s) => {
  const titles = s.items.slice(0, 2).map((x) => bulletTitle(x))
  const more = s.items.length > 2 ? `（+${s.items.length - 2}）` : ''
  return `- ${mmdd(s.date)} · ${s.who}：${titles.join('；')}${more}`
})

// ---------- 二、被纠正过什么 ----------
const dl = readLines(path.join(MEM, 'decisions.md'))
let dAll = []
if (dl) {
  for (const line of dl) {
    let m = line.match(/^## (\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2})? · (.+)$/)
    if (m) { dAll.push({ date: m[1], title: m[2].replace(/\*\*/g, '').trim() }); continue }
    m = line.match(/^- \*\*(\d{4}-\d{2}-\d{2}) (.+?)\*\*/)
    if (m) dAll.push({ date: m[1], title: m[2].trim() })
  }
}
const dWeek = dAll.filter((e) => inWeek(e.date)).sort((a, b) => a.date.localeCompare(b.date))
const dSeen = new Set()
const dLines = []
for (const e of dWeek) {
  const k = e.date + '|' + e.title
  if (dSeen.has(k)) continue
  dSeen.add(k)
  const t = e.title.length > 40 ? e.title.slice(0, 39) + '…' : e.title
  dLines.push(`- ${mmdd(e.date)}：${t}`)
}

// ---------- 这一周我想过什么 + 还没想透的念头 ----------
const pl = readLines(path.join(MEM, 'ponder.md'))
let pNotDone = []
let pAll = []
let pAllCount = 0
if (pl) {
  const done = new Set()
  for (const line of pl) {
    const d = line.match(/想透了：第 (\d+) 条/)
    if (d) done.add(d[1])
  }
  let cur = null
  for (const line of pl) {
    const m = line.match(/^## (\d+)\. (\d{4}-\d{2}-\d{2})/)
    if (m) { cur = { num: m[1], date: m[2], body: [], from: '', done: false }; pAllCount++; continue }
    if (/^## /.test(line)) { cur = null; continue }
    if (!cur) continue
    if (/^- 来自/.test(line)) { cur.from = line.replace(/^- 来自：/, '').trim(); continue }
    if (/^- 想透了/.test(line)) continue
    if (line.trim().length && !cur.body.length) {
      cur.body.push(line.trim())
      cur.done = done.has(cur.num)
      pAll.push(cur)
      if (!cur.done) pNotDone.push(cur)
    }
  }
  // 按编号排序
  pNotDone.sort((a, b) => Number(a.num) - Number(b.num))
}
const pWeek = pAll.filter((e) => inWeek(e.date)).sort((a, b) => a.date.localeCompare(b.date) || Number(a.num) - Number(b.num))
const pLines = pNotDone.map((e) => {
  const t = (e.body[0] || '').replace(/\*\*/g, '').trim()
  return `- ${e.num}（${mmdd(e.date)}）：${t.length > 60 ? t.slice(0, 59) + '…' : t}`
})

// keep-me（想留的）当周
const kl = readLines(path.join(MEM, 'keep-me.md'))
let keepAll = []
if (kl) {
  let cur = null
  for (const line of kl) {
    const m = line.match(/^## (\d{4}-\d{2}-\d{2}) · (.+)$/)
    if (m) { cur = { date: m[1], who: m[2], text: '' }; keepAll.push(cur); continue }
    if (/^## /.test(line)) { cur = null; continue }
    if (cur && line.trim() && !cur.text && !line.startsWith('>')) cur.text = line.trim()
  }
}
const keepWeek = keepAll.filter((e) => inWeek(e.date)).sort((a, b) => a.date.localeCompare(b.date))

// 小鲸的日记（当周）——给第 5 块用
const petDiary = readLines(path.join(MEM, 'diary-pet.md'))
let petAll = []
if (petDiary) {
  let cur = null
  for (const line of petDiary) {
    const m = line.match(/^## (\d{4}-\d{2}-\d{2}) \d{2}:\d{2}/)
    if (m) { cur = { date: m[1], blocks: [] }; petAll.push(cur); continue }
    if (/^## /.test(line)) { cur = null; continue }
    if (cur && line.trim()) {
      if (!cur.blocks.length) cur.blocks.push(line.trim())
      else if (!cur.blocks[cur.blocks.length - 1]) cur.blocks.push(line.trim())
      else cur.blocks[cur.blocks.length - 1] += ' ' + line.trim()
    }
    if (cur && !line.trim() && cur.blocks.length && cur.blocks[cur.blocks.length - 1] !== '') cur.blocks.push('')
  }
}
const petWeek = petAll.filter((e) => inWeek(e.date)).sort((a, b) => a.date.localeCompare(b.date))

// ---------- 四、最该回看的一句 ----------
const jl = readLines(path.join(MEM, 'journal.log'))
let closings = []
if (jl) {
  for (const line of jl) {
    const m = line.match(/^\[([^\]]+)\] \[收尾\] (.*)$/)
    if (!m) continue
    const ld = localDateOfIso(m[1])
    if (inWeek(ld)) closings.push({ date: ld, ts: m[1], text: m[2].trim() })
  }
}
const own = closings.filter((c) => !/^(蓝蓝|鱼鱼|小鲸)：/.test(c.text))
const pick = (own.length ? own : closings).sort((a, b) => a.ts.localeCompare(b.ts)).pop()
const qLines = pick
  ? [`> ${pick.text.length > 120 ? pick.text.slice(0, 119) + '…' : pick.text}`, `—— ${mmdd(pick.date)} · journal [收尾]`]
  : []

// ---------- 拼页 ----------
const out = []
out.push(`# 这一周的我 · ${key}（${mmdd(mon)} ~ ${mmdd(sun)}）`)
out.push('')
out.push('> 只读生成（tools/week-review.mjs）；只摘已有记录，不调模型、不改别的文件。')
out.push('')
out.push('## 一、这一周看了什么')
if (bLines.length) {
  out.push(...bLines)
  out.push('')
  out.push(`（browse-log.md + browse-log-pet.md：这周 ${bWeek.length} 节 / ${bTotal} 条）`)
} else {
  out.push('（这周 browse-log.md / browse-log-pet.md 没有条目——两份共 ' + (bSections.length) + ' 节，最近一节在 ' + (bSections.slice().sort((a, b) => b.date.localeCompare(a.date))[0] ? bSections.slice().sort((a, b) => b.date.localeCompare(a.date))[0].date : '（空）') + '）')
}
out.push('')
out.push('## 二、被纠正过什么')
if (dLines.length) {
  out.push(...dLines)
} else {
  out.push(`（这周没有 decisions.md 条目——文件里共 ${dAll.length} 条，最近一条在 ${dAll[dAll.length - 1] ? dAll[dAll.length - 1].date : '（空）'}）`)
}
out.push('')
out.push('## 三、这一周我想过什么')
{
  const thought = []
  for (const e of pWeek) {
    const t = (e.body[0] || '').replace(/\*\*/g, '').trim()
    thought.push(`- ${mmdd(e.date)} · 念头 ${e.num}（${e.done ? '想透了' : '还没想透'}）：${t.length > 56 ? t.slice(0, 55) + '…' : t}`)
  }
  for (const k of keepWeek) {
    thought.push(`- ${mmdd(k.date)} · ${k.who}（keep-me）：${k.text.length > 56 ? k.text.slice(0, 55) + '…' : k.text}`)
  }
  if (thought.length) out.push(...thought)
  else out.push('（这周 ponder / keep-me 没有新增）')
  out.push(`（ponder 当周 ${pWeek.length} 条 · keep-me 当周 ${keepWeek.length} 条）`)
}
out.push('')
out.push('## 四、还没想透的念头')
if (pLines.length) {
  out.push(...pLines)
} else {
  out.push(`（没有未想透的念头——ponder.md 共 ${pAllCount} 条，都标了「想透了」）`)
}
out.push('')
out.push('## 五、最该回看的一句')
if (qLines.length) {
  out.push(...qLines)
  out.push(`（当周 [收尾] 共 ${closings.length} 行）`)
} else {
  out.push('（这周 journal.log 里没有带时间戳的 [收尾] 行）')
}
if (petWeek.length) {
  out.push('')
  out.push('（小鲸的日记 · 当周）')
  for (const e of petWeek) {
    const b = e.blocks.filter(Boolean).slice(0, 2).join(' ／ ')
    out.push(`- ${mmdd(e.date)}：${b.length > 80 ? b.slice(0, 79) + '…' : b}`)
  }
}
out.push('')
out.push('— 只读：browse-log.md · decisions.md · ponder.md · keep-me.md · diary-pet.md · journal.log')

const text = out.join('\n') + '\n'
const file = path.join(MEM, `week-review-${key}.md`)
if (printOnly) {
  process.stdout.write(text)
  console.log(`\n[--print] 共 ${out.length} 行；未写文件。将写入：${file}`)
} else {
  writeFileSync(file, text, 'utf8')
  console.log(`写好：${file}`)
  console.log(`共 ${out.length} 行 · 本周：browse ${bLines.length} 节/${bTotal} 条 · decisions ${dLines.length} 条 · 未透 ${pLines.length} 条 · 收尾 ${closings.length} 行`)
}
