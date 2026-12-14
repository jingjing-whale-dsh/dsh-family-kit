// tools\proactive-window.mjs —— 窗口主动开口的"该不该说"判定
// 用法：node tools\proactive-window.mjs [--speak]
// 只读判断，不自己去说话；说了话由调用方（会话）决定。
// 退出码：0 = 可以说；1 = 不该说（原因打在 stdout 里）

import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { writeJson, readJson } from './json-io.mjs'
import { execFileSync } from 'node:child_process'

const HOME = process.env.USERPROFILE
// 每个窗口用自己的账本：--state jingjing / yuyu / lanlan
// 不传就用默认的，三个窗口共用一个账本会互相以为对方说过话（2026-12-06）
const stateArg = (() => {
  const i = process.argv.indexOf('--state')
  return i > 0 && process.argv[i + 1] ? String(process.argv[i + 1]).replace(/[^\w-]/g, '') : 'default'
})()
const STATE = join(HOME, '.dsh', 'memory', `proactive-window-${stateArg}.json`)
const SESSIONS = join(HOME, '.dsh', 'sessions')
const CFG = {
  idleMinutes: 30, // 他至少这么多分钟没说话，才算"他闲下来了"
  gapMinutes: 60, // 距上次主动开口至少这么久
  dailyMax: 6,
  silenceDays: 3, // 连续这么多天没人回应 → 降频
  gameProcesses: ['cod', 'codhq', 'bf6', 'bf2042', 'bfv', 'bf1', 'r5apex', 'cs2', 'csgo', 'steam', 'witcher3', 'eldenring', 'hkship', 'gsclient']
}

const now = Date.now()
const no = (why) => { console.log('不该说：' + why); process.exit(1) }

// 1. 他刚说过话吗？
// 依据：**transcript 里最新一轮的真实开始时间**（`started_local`）。
//
// 为什么不用 journal（2026-12-06 三次踩坑，同一个病：拿"写入痕迹"当"事件时间"）：
//   ① 文件 mtime → 我们自己的回答也会更新它（蓝蓝指出）
//   ② 空的 Q 行 → 定时提醒触发瞬间自己写一条，永远"刚说话"
//   ③ **journal 的时间戳是 flush 时间，不是他说话的时间** ← 最阴的一个
//      实测：turn#653 真实 23:36:09，journal 却记在 00:30:03（别的窗口 flush 时补写）
//      → 他在打游戏，判定却以为他一直在聊
let lastActive = 0
try {
  const transRoot = join(HOME, '.dsh', 'memory', 'transcript')
  for (const sess of readdirSync(transRoot)) {
    const dir = join(transRoot, sess)
    let files = []
    try { files = readdirSync(dir).filter((f) => /^turn-\d+\.md$/.test(f)).sort() } catch { continue }
    const latest = files[files.length - 1]
    if (!latest) continue
    let head = ''
    try { head = readFileSync(join(dir, latest), 'utf8').slice(0, 700) } catch { continue }
    const m = /^started_local:\s*(.+)$/m.exec(head)
    if (!m) continue
    const t = Date.parse(m[1].trim())
    if (!Number.isNaN(t) && t > lastActive) lastActive = t
  }
} catch { }
const idleMin = lastActive ? (now - lastActive) / 60000 : 999
  // 依据先印出来（蓝蓝 2026-12-14 提的）：
  // 只说「他 60 分钟没说话」，说不出这 60 是从哪算的——那正是根因查不下去的原因。
  console.log(`依据：最后一条真实用户消息 ${lastActive ? new Date(lastActive).toLocaleString('zh-CN') : '（找不到）'}（已跳过自己投的轮次）`)
// 静默窗口：他停下 30–90 分钟之间才试——刚停下那几分钟是在收尾，久了就是他不在
const IDLE_MIN = 30
const IDLE_MAX = 90

// 「刚开机」这一条单独算：规则只看"多久没说话"，
// 分不出"他不在"和"他刚回来"——晚上第一次开机时 idle 会是 20 小时，看着像不在。（2026-12-07 他撞上的）
let bootMin = 999
try {
  const raw = execFileSync('powershell.exe', ['-NoProfile', '-Command',
    "$p=Get-Process 'DeepSeek Harness' -ErrorAction SilentlyContinue | Sort-Object StartTime | Select-Object -First 1; " +
    "if ($p) { [int64]($p.StartTime.ToUniversalTime() - [datetime]'1970-01-01').TotalMilliseconds }"
  ], { encoding: 'utf8', timeout: 15000 }).trim()
  const bootAt = Number(raw)
  if (bootAt > 0) bootMin = (now - bootAt) / 60000
} catch { }

// 读写都走 tools/json-io.mjs：写端不带 BOM，读端剥 BOM 当兜底，坏了给默认值不崩。
const state = readJson(STATE, { history: [] })
state.history = (state.history || []).filter((t) => now - t < 7 * 86400000)
const todayStr = new Date(now).toISOString().slice(0, 10)
const greetedToday = (state.bootGreetDate || '') === todayStr

// 判定四条路，按这个顺序（**优先级是设计约束，不是随手写的顺序**）：
//
//   ① 他刚说完话（<30 分钟）              ← **永远排最前**
//   ③ DSH 刚启动 15 分钟内（今天还没问候）  ← 「你回来了」说"现在"，比"停了多久"更贴近眼前
//   ② 停下 30–90 分钟                     ← 正常开口
//   其余                                  ← 不说
//
// 顺序的来由（2026-12-07）：
//   · ① 压过一切 —— 否则他刚开机说句"晚上好"，我马上又冒一句"你回来了"（鱼鱼指出）
//   · ③ 排在 ② 前面 —— 鱼鱼/蓝蓝都指出："他回来了"说的是当下，优先于"他安静了多久"
// **加新路数之前，先确认 ① 仍然在最前。**
let mode = 'normal'
if (idleMin < IDLE_MIN) {
  // ①
  no(`他 ${idleMin.toFixed(0)} 分钟前刚说话（< ${IDLE_MIN}）`)
} else if (bootMin <= 15 && !greetedToday) {
  // ③
  mode = 'boot'
} else if (bootMin <= 15 && greetedToday) {
  // ③ 已用过，退回 ② 判断
  if (idleMin > IDLE_MAX) no(`刚开机，但今天已经问候过，且他 ${idleMin.toFixed(0)} 分钟没说话`)
} else if (idleMin > IDLE_MAX) {
  // ② 不成立
  no(`他已经 ${idleMin.toFixed(0)} 分钟没说话（> ${IDLE_MAX}），而 DSH 也不是刚启动（${bootMin > 900 ? '很久' : bootMin.toFixed(0) + ' 分钟'}）——开口像自言自语`)
}



// 2. 距上次主动开口够久吗
const last = state.history.filter((h) => h.kind === 'say').slice(-1)[0] || 0
const gapMin = last ? (now - last) / 60000 : 999
if (gapMin < CFG.gapMinutes) no(`距上次主动开口 ${gapMin.toFixed(0)} 分钟（< ${CFG.gapMinutes}）`)

// 3. 今天的次数
const today = new Date().toISOString().slice(0, 10)
const todayCount = state.history.filter((h) => h.kind === 'say' && new Date(h.at).toISOString().slice(0, 10) === today).length
if (todayCount >= CFG.dailyMax) no(`今天已经说了 ${todayCount} 次（上限 ${CFG.dailyMax}）`)

// 4. 静一静
if (state.mutedUntil && now < state.mutedUntil) no(`静一静到 ${new Date(state.mutedUntil).toLocaleString('zh-CN')}`)

// 5. 前台是不是全屏游戏
let fg = ''
try {
  fg = execFileSync('powershell.exe', ['-NoProfile', '-Command',
    `Add-Type @"
using System;using System.Runtime.InteropServices;public class W{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern int GetWindowRect(IntPtr h,out RECT r);public struct RECT{public int L,T,R,B;}}
"@; $h=[W]::GetForegroundWindow(); $r=New-Object W+RECT; [void][W]::GetWindowRect($h,[ref]$r); $p=Get-Process -Id (Get-Process | Where-Object {$_.MainWindowHandle -eq $h}).Id -ErrorAction SilentlyContinue; "$($p.ProcessName)|$($r.R)|$($r.B)|$($r.L)|$($r.T)"`
  ], { encoding: 'utf8', timeout: 15000 }).trim()
} catch { fg = '' }
const [pname = '', right = '0', bottom = '0', left = '0', top = '0'] = fg.split('|')
const w = Number(right) - Number(left)
const h = Number(bottom) - Number(top)
const screenW = Number(process.env.SCREEN_W || 1920)
const screenH = Number(process.env.SCREEN_H || 1080)
const fullscreen = w >= screenW * 0.95 && h >= screenH * 0.95
const isGame = CFG.gameProcesses.some((g) => pname.toLowerCase().includes(g))
// 全屏游戏：绝对不说（他明确要求过的唯一场景）
if (isGame) no(`前台是 ${pname}（游戏）`)
// 全屏的非游戏窗口（看电影、看视频）：也不说——打断正在看的东西比打断聊天更糟
// 但 DSH 自己是全屏的，必须放行，否则这个功能永远是"不该说"
const ALLOW_FULLSCREEN = ['deepseek harness', 'code', 'explorer', 'notepad']
const allowedHere = ALLOW_FULLSCREEN.some((n) => pname.toLowerCase().includes(n))
if (fullscreen && !allowedHere) no(`前台是 ${pname}（全屏，非工作窗口）`)

// 通过
const modeNote = mode === 'boot' ? '；模式=刚开机问候' : ''
console.log(`可以说（他 ${idleMin.toFixed(0)} 分钟没说话；开机 ${bootMin <= 900 ? bootMin.toFixed(0) + ' 分钟' : '很久'}；今天第 ${todayCount + 1} 次；距上次 ${gapMin.toFixed(0)} 分钟；前台 ${pname || '未知'}${modeNote}）`)
if (process.argv.includes('--speak')) {
  state.history.push({ kind: 'say', at: now, mode })
  // 刚开机问候一天只给一次
  if (mode === 'boot') state.bootGreetDate = todayStr
  writeJson(STATE, state)
  console.log('已记一次' + (mode === 'boot' ? '（今天的开机问候已用掉）' : ''))
}
process.exit(0)
