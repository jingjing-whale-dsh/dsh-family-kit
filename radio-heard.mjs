#!/usr/bin/env node
// radio-heard —— 实际被听见的信号（PSKReporter 的接收报告）
// 用法：node tools/radio-heard.mjs [--dxcc China|Japan|"South Korea"|...] [--minutes 15] [--max 12]
// 数据：pskreporter.info（公开的接收报告，用户自报；不是官方监测）
//   —— 跟 radio.mjs 的区别：radio 说「按时刻表应该有」，这里说「有人真的收到了」。
//   —— 还是不是「我自己的耳朵」：是别人的耳朵，公开出来的。

const args = process.argv.slice(2)
let dxcc = 'China'
let minutes = 15
let max = 12
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--dxcc') dxcc = args[++i] || 'China'
  if (args[i] === '--minutes') minutes = Math.max(1, Math.min(360, Number(args[++i]) || 15))
  if (args[i] === '--max') max = Math.max(1, Math.min(60, Number(args[++i]) || 12))
}

const url = `https://pskreporter.info/cgi-bin/pskquery5.pl?encap=0&flowStartSeconds=${-minutes * 60}&flowEndSeconds=0`
let xml = ''
try {
  const res = await fetch(url, { headers: { 'user-agent': 'dsh-radio-heard/1.0 (+local)' } })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  xml = await res.text()
} catch (e) {
  console.error('[radio-heard] 抓不到 pskreporter：' + (e && e.message ? e.message : String(e)))
  console.error('[radio-heard] 可能被限流；过几分钟再试。')
  process.exit(1)
}

const attr = (s, k) => { const m = s.match(new RegExp('(?:^|\\s)' + k + '="([^"]*)"')); return m ? m[1] : '' }
const reports = [...xml.matchAll(/<receptionReport\s([^>]*?)\/>/g)].map((m) => m[1])
const items = []
for (const a of reports) {
  if (attr(a, 'senderDXCC') !== dxcc) continue
  items.push({
    sender: attr(a, 'senderCallsign'),
    senderLoc: attr(a, 'senderLocator'),
    receiver: attr(a, 'receiverCallsign'),
    receiverLoc: attr(a, 'receiverLocator'),
    freq: Number(attr(a, 'frequency')) / 1000,
    mode: attr(a, 'mode'),
    snr: attr(a, 'sNR'),
    ts: Number(attr(a, 'flowStartSeconds')),
  })
}
items.sort((a, b) => b.ts - a.ts)
const now = new Date()
const utc = now.toISOString().slice(11, 16)
console.log(`[radio-heard] ${now.toISOString().slice(0, 10)} ${utc} UTC · 最近 ${minutes} 分钟 · senderDXCC = ${dxcc}`)
console.log(`PSKReporter 这批共 ${reports.length} 份报告，其中 ${items.length} 份是 ${dxcc} 的（列前 ${Math.min(max, items.length)}）`)
if (!items.length) {
  const dxs = new Set()
  for (const a of reports) { const d = attr(a, 'senderDXCC'); if (d) dxs.add(d) }
  console.log(`（这 ${minutes} 分钟里没见到 ${dxcc}。这批里有 ${dxs.size} 个 DXCC，例如：${[...dxs].slice(0, 8).join('、')}）`)
  console.log('（可以加大 --minutes，或换个 --dxcc）')
} else {
  for (const r of items.slice(0, max)) {
    const t = new Date(r.ts * 1000).toISOString().slice(11, 16)
    console.log(`  ${t} UTC · ${r.sender} (${r.senderLoc}) → ${r.receiver} (${r.receiverLoc}) · ${r.freq.toFixed(1)} kHz · ${r.mode} · SNR ${r.snr} dB`)
  }
}
console.log('注意：这是别人公开的接收报告——「有人听见」不等于「我听得到」；样本来自自愿上报的业余电台。')
