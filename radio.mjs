#!/usr/bin/env node
// radio —— 短波广播：此刻在播什么（第 45 包，2026-12-26，看 Etere #16609 起的念头）
// 用法：node tools\radio.mjs [--lang chinese|korean|japanese|english|any] [--at HH:MM] [--max 12]
// 数据：short-wave.info（公开的时刻表；只读，不发信，不收音）
//   —— 注意：这不等于「听到」；它只告诉你「按时刻表，此刻这个频率应该有节目」。

const args = process.argv.slice(2)
let langArg = 'chinese'
let at = ''
let max = 12
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--lang') langArg = (args[++i] || 'chinese').toLowerCase()
  if (args[i] === '--at') at = args[++i] || ''
  if (args[i] === '--max') max = Math.max(1, Math.min(60, Number(args[++i]) || 12))
}
const LANGS = {
  chinese: { form: 'Chinese (普通话)', label: '中文' },
  korean: { form: 'Korean (한국어)', label: '韩语' },
  japanese: { form: 'Japanese (日本語)', label: '日语' },
  english: { form: 'English', label: '英语' },
  any: { form: 'Any Language', label: '任何语言' },
}
const lang = LANGS[langArg] || LANGS.chinese

const now = new Date()
const utc = at
  ? at.replace(':', '').padStart(4, '0')
  : String(now.getUTCHours()).padStart(2, '0') + String(now.getUTCMinutes()).padStart(2, '0')
const hh = utc.slice(0, 2)
const mm = utc.slice(2, 4)

const body = new URLSearchParams({ station: 'Any Station', language: lang.form, now: hh, now2: mm, submit: 'GO' })
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const cacheDir = path.join(os.tmpdir(), 'dsh-radio')
const cacheFile = path.join(cacheDir, `${langArg}-${hh}${mm}.html`)
let html = ''
let fromCache = false
try {
  const st = statSync(cacheFile)
  if (Date.now() - st.mtimeMs < 10 * 60 * 1000) { html = readFileSync(cacheFile, 'utf8'); fromCache = true }
} catch { /* 没有缓存 */ }
if (!html) {
  try {
    const res = await fetch('https://www.short-wave.info/index.php', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'dsh-radio/1.0 (+local)' },
      body: body.toString(),
    })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    html = await res.text()
    try { mkdirSync(cacheDir, { recursive: true }); writeFileSync(cacheFile, html, 'utf8') } catch { /* 缓存失败不影响 */ }
  } catch (e) {
    // 429 之类：有旧缓存就用旧的（10 小时内），并说明
    try {
      html = readFileSync(cacheFile, 'utf8')
      fromCache = true
      console.error('[radio] short-wave.info 这次没抓到（' + (e && e.message ? e.message : String(e)) + '）——用了旧缓存（当天的）')
    } catch {
      console.error('[radio] 抓不到 short-wave.info：' + (e && e.message ? e.message : String(e)))
      console.error('[radio] 可能是被限流（429）；过几分钟再试。')
      process.exit(1)
    }
  }
}

function clean(s) {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#8201;|&#8202;|&#8239;/g, ' ')
    .replace(/&#176;/g, '°')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

const rows = [...html.matchAll(/<tr[^>]*class="onair"[^>]*>[\s\S]*?<\/tr>/g)].map((m) => m[0])
const parsed = []
for (const row of rows) {
  const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => clean(m[1]))
  if (cells.length < 8) continue
  const freq = cells[0].replace(/[^\d]/g, '')
  if (!freq || !cells[1]) continue
  parsed.push({
    freq: Number(freq),
    station: cells[1],
    start: cells[2],
    end: cells[3],
    days: cells[4],
    power: cells[6],
    site: cells[8] || '',
  })
}
parsed.sort((a, b) => a.freq - b.freq)
const shown = parsed.slice(0, max)
const kst = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(now)
console.log(`[radio] ${now.toISOString().slice(0, 10)} ${hh}:${mm} UTC（韩国 ${kst}）· ${lang.label}短波 · short-wave.info${fromCache ? '（缓存）' : ''}`)
console.log(`按时刻表此刻在播：${parsed.length} 条${parsed.length > max ? `（列前 ${max} 条，--max 可改）` : ''}`)
if (!parsed.length) {
  console.log('（这一时刻、这个语言下没有排播——换个语言或换个时间试试）')
} else {
  for (const r of shown) console.log(`  ${String(r.freq).padStart(5)} kHz · ${r.station} · ${r.start}–${r.end} UTC · ${r.power || '?'} kW · ${r.site || ''}`)
}
console.log('注意：这是时刻表，不是耳朵——「应该有」不等于「此刻收得到」。')
