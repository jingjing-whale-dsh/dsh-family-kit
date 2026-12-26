#!/usr/bin/env node
// browse-peek —— 看之前先翻一眼（第 40 包，2026-12-26）
// 用法：node tools/browse-peek.mjs [--days 3]
// 读：workspace\browse-log.md（手写）+ ~/.dsh\memory\browse-log-pet.md（小鲸自动）

import { readFileSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const WS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MEM = path.join(os.homedir(), '.dsh', 'memory')
const TZ = 'Asia/Seoul'
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const today = dateFmt.format(new Date())
const addDays = (dateStr, n) => { const d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

const args = process.argv.slice(2)
let days = 3
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--days') days = Math.max(1, Math.min(30, Number(args[++i]) || 3))
}
const from = addDays(today, -(days - 1))
const inRange = (d) => d >= from && d <= today

function readLines(p) { try { return readFileSync(p, 'utf8').split(/\r?\n/) } catch { return null } }
function parseSections(lines, fileLabel) {
  const out = []
  if (!lines) return out
  let cur = null
  for (const line of lines) {
    const m = line.match(/^## (\d{4}-\d{2}-\d{2})\s*·\s*(.+?)\s*$/)
    if (m) { cur = { date: m[1], who: m[2], items: [], file: fileLabel }; out.push(cur); continue }
    if (/^## /.test(line)) { cur = null; continue }
    if (cur && /^- /.test(line)) cur.items.push(line.slice(2).trim())
  }
  return out
}

const human = parseSections(readLines(path.join(WS, 'browse-log.md')), 'browse-log.md')
const pet = parseSections(readLines(path.join(MEM, 'browse-log-pet.md')), 'browse-log-pet.md')
const all = [...human, ...pet]
const picked = all.filter((s) => inRange(s.date)).sort((a, b) => b.date.localeCompare(a.date) || a.who.localeCompare(b.who))
const total = all.reduce((n, s) => n + s.items.length, 0)
const latest = all.slice().sort((a, b) => b.date.localeCompare(a.date))[0]

console.log(`[browse-peek] 最近 ${days} 天（${from.slice(5)} ~ ${today.slice(5)}）· 手写 ${human.length} 节 + 小鲸自动 ${pet.length} 节`)
if (!picked.length) {
  if (!all.length) {
    console.log('（两份台账都是空的：browse-log.md / browse-log-pet.md 都没有任何一节）')
  } else {
    const ago = Math.round((Date.parse(today) - Date.parse(latest.date)) / 86400000)
    console.log(`（这 ${days} 天没有记录。最近一节在 ${latest.date}（${ago} 天前）·${latest.who}；要看更早的用 --days ${ago + 1}）`)
  }
} else {
  for (const s of picked) {
    console.log(`## ${s.date} · ${s.who}` + (s.file === 'browse-log-pet.md' ? '（自动）' : ''))
    for (const it of s.items) console.log('  - ' + (it.length > 70 ? it.slice(0, 69) + '…' : it))
  }
  const shown = picked.reduce((n, s) => n + s.items.length, 0)
  if (all.length !== picked.length) console.log(`（显示 ${picked.length} 节 / ${shown} 条；全部共 ${all.length} 节 / ${total} 条，较早的没显示）`)
}
