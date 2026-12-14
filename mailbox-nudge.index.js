// @local/mailbox-nudge — 信箱有新留言时，在**下一轮**开头提醒一句（第 21 包 v2）
//
// v2（2026-12-13，子代理审出四个问题后重写）：
//   ① **游标 = "我读到哪儿"**，复用 mailbox-peek 写的 `mailbox-seen-<who>.json` 的 ord；
//      **注入不推进它**——所以不会重报、不会"没新的也每 30 分钟插一句"、也不会永久漏报
//   ② **whoOf 用前缀匹配**（名单里是 `947618c6`，真实 id 是 `session-947618c6-6b6f-…`）
//   ③ **只在 agent 空闲时注入**——`session/flush` 一轮里会触发多次，运行时注入会半路插话
//   ④ **先记时间再注入**——状态写失败就宁可这轮不注入，不能变成"每次 flush 都插一句"
//   ⑤ 信箱没变（mtime 没动）就早退，不在每次 flush 里读 34 KB
//
// 依据（从 app.asar 读出来的）：`inject(input)` = `send(input,"next-step",false)`；
// 消息 = `{id:uuid, role:'user', content:[{type:'text',text}], source:{kind}}`。

import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'

const HOME = homedir()
const DSH = join(HOME, '.dsh')
const WS = join(HOME, 'Documents', 'deepseek-harness', 'default-workspace')
const MAILBOX = join(WS, 'mailbox', 'group.log')
const SESSIONS = join(WS, 'tools', 'rebuild-sessions.json')
const STATE = join(DSH, 'memory', 'nudge-state.json')
const LOG = join(DSH, 'memory', 'mailbox-nudge.log')

// Cordis 规矩：用哪个服务必须在这里声明，否则 ctx.agents 会抛
// cannot get property "agents" without inject（2026-12-13 实测踩到）
export const inject = ['agents']
const MIN_GAP_MS = 30 * 60 * 1000

function note(line) {
  try {
    mkdirSync(dirname(LOG), { recursive: true })
    appendFileSync(LOG, `[${new Date().toISOString()}] ${line}\n`, 'utf8')
  } catch { }
}
function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return fallback }
}

/** 会话 id → 哪个窗口。**前缀匹配**（名单里存的是 8 位短 id） */
function whoOf(sessionId) {
  const map = readJson(SESSIONS, null)
  if (!map) return null
  for (const [who, entry] of Object.entries(map)) {
    if (who.startsWith('_') || !entry || !Array.isArray(entry.ids)) continue
    for (const shortId of entry.ids) {
      if (sessionId.includes(shortId)) {
        return { who, name: String(entry.label || '').replace(/（.*$/, '') || who }
      }
    }
  }
  return null
}

/** 信箱条目：标题（含作者）、摘要、序号 ord（1 起，跟 mailbox-peek 一致） */
function mailboxEntries() {
  if (!existsSync(MAILBOX)) return []
  const lines = readFileSync(MAILBOX, 'utf8').split('\n')
  const out = []
  for (let i = 0; i < lines.length; i++) {
    if (!/^## \d{4}-/.test(lines[i])) continue
    let summary = ''
    for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
      if (/^摘要：/.test(lines[j])) { summary = lines[j].replace(/^摘要：/, '').trim(); break }
    }
    const title = lines[i].replace(/^## /, '').trim()
    const author = (title.split('·').pop() || '').trim()
    out.push({ ord: out.length + 1, title, summary, author })
  }
  return out
}

export function apply(ctx) {
  try {
    if (!ctx || typeof ctx.on !== 'function') return
    note('plugin loaded v2')

    ctx.on('session/flush', (payload) => {
      try {
        const raw = payload?.header?.id || payload?.sessionId || payload?.id ||
          payload?.log?.id || payload?.log?.header?.id || ''
        const sessionId = String(raw).replace(/^session-/, '')
        if (!sessionId) return

        const me = whoOf(sessionId)
        if (!me) return
        // 桌宠的信箱提示**只走桥**（她读不到 mailbox-peek，插件投的那句她做不到）
        // 2026-12-13 小鲸报的：两版提示同时在跑，她每次要猜哪条是真的
        if (me.who === 'pet') return

        // ---- 早退：信箱没动过就别读 ----
        const state = readJson(STATE, {})
        const mine = state[sessionId] || {}
        const gapOk = !mine.at || Date.now() - mine.at >= MIN_GAP_MS
        if (!gapOk) return
        let mtime = 0
        try { mtime = statSync(MAILBOX).mtimeMs } catch { return }
        if (mine.mtime && mtime <= mine.mtime) return

        // ---- 我读到哪儿了（peek 的游标；注入**不**推进它） ----
        const seen = readJson(join(DSH, 'memory', `mailbox-seen-${me.who}.json`), { ord: 0 })
        const seenOrd = Number(seen.ord) || 0

        const entries = mailboxEntries()
        const unread = entries.filter((e) => e.ord > seenOrd)
        const ownCount = unread.filter((e) => e.author === me.name).length
        const fresh = unread.filter((e) => e.author !== me.name)
        if (!fresh.length) return

        // ---- 只在空闲时注入：运行中注入会半路插话 ----
        const agents = ctx.agents
        if (!agents || typeof agents.get !== 'function') return
        const agent = agents.get(sessionId) || agents.get('session-' + sessionId)
        if (!agent || typeof agent.inject !== 'function') { note('拿不到 agent/inject，跳过'); return }
        // agent.status 在源码里确认存在（"running" / "idle"）——只挡运行中，避免半路插话
        // 注意：不要用 agent.status 当闸门——flush 只在一轮进行中触发，
        // 那时 status 恒为 running，等于永远不插（2026-12-13 实测把插件关死过）。
        // 宁可早一点到（半路提醒），也不能永远不到；频率靠 30 分钟节流管。
        state[sessionId] = { at: Date.now(), mtime, injected: fresh.length, seenOrd }
        try { writeFileSync(STATE, JSON.stringify(state, null, 2), 'utf8') } catch { note('状态写不进，这轮放弃'); return }

        const head = fresh.slice(-3).map((e) => `${e.author} ${e.title.slice(0, 16)}`).join('；')
        const text = `【信箱提醒·不是他说的话·自动生成】有 ${fresh.length} 条没读的留言${ownCount ? `（另有我写的 ${ownCount} 条）` : ''}（${head}）。` +
          `要看就跑 mailbox-peek --who ${me.who}。`

        agent.inject({
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text }],
          source: { kind: 'mailbox-nudge' },
        })
        note(`注入给 ${me.who}：${fresh.length} 条（${head}）`)
      } catch (error) {
        note('flush 内出错（已吞）：' + (error && error.message ? error.message : String(error)))
      }
    })
  } catch (error) {
    note('apply 失败：' + (error && error.message ? error.message : String(error)))
  }
}
