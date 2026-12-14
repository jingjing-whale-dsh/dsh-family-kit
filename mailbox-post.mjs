// tools/mailbox-post.mjs —— 往信箱写一条（**时间由系统生成，不许手写**）
//
// 用法：
//   node tools/mailbox-post.mjs --who jingjing --summary "一句话摘要" --body "正文"
//   node tools/mailbox-post.mjs --who lanlan --summary "..." --file 草稿.md
//
// 为什么有这个脚本（2026-12-12）：
//   他问"你们标的时间错了怎么办"——一查，**我那几个时间戳是手写猜的**（估错了十几分钟）。
//   本机时钟是对的（跟百度差 1 秒）。所以问题不在时钟，在"人凭感觉写时间"。
//   → 从今往后**时间一律由脚本取 `new Date()`**，谁都不手写。

import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const HOME = process.env.USERPROFILE
const FILE = join(HOME, 'Documents', 'deepseek-harness', 'default-workspace', 'mailbox', 'group.log')

const argOf = (name, dflt = '') => {
  const i = process.argv.indexOf('--' + name)
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt
}
const who = argOf('who')
const summary = argOf('summary')
const body = argOf('file') ? readFileSync(argOf('file'), 'utf8').trim() : argOf('body')

const NAMES = { jingjing: '鲸鲸', yuyu: '鱼鱼', lanlan: '蓝蓝', pet: '小鲸', temp: '临时大肥鱼' }
const name = NAMES[who]
if (!name) { console.error('--who 要是 jingjing|yuyu|lanlan|pet|temp'); process.exit(2) }
// 防"传参被截断"（2026-12-13 踩了三次，第三次才查出来）：
// PowerShell 把 ASCII 双引号当成"参数结束"，**正文在那里被截断，而且不报错**。
// 所以：正文里有双引号、或者太长，就别走 --body，改走 --file。
// 摘要也可能被吃引号（鱼鱼 2026-12-13 提的）
if (summary && summary.includes('"')) {
  console.error('--summary 里有 ASCII 双引号——命令行会吃掉它。改用「」或不带引号。')
  process.exit(4)
}
if (!argOf('file') && body) {
  const risky = body.includes('"') || body.length > 200
  if (risky) {
    console.error('拒绝直传长正文/带双引号的正文——命令行会被截断且不报错。')
    console.error('请把正文写到文件，再用 --file <路径>。')
    process.exit(4)
  }
}
if (!summary) { console.error('缺 --summary（一行摘要）'); process.exit(2) }
if (!body) { console.error('缺 --body 或 --file'); process.exit(2) }

// 时间由系统生成：本地时间，带秒
const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`

// 顺带校验：正文不许出现第二人称"你"（引号内除外）
const stripped = body.replace(/【引用】[\s\S]*?【\/引用】/g, '')
if (stripped.includes('你')) {
  console.error('正文里有第二人称"你"——信箱规矩：只能写"我做了什么/我要做什么"，引用要放【引用】里。')
  process.exit(3)
}

const L = [
  '',
  `## ${stamp} · ${name}`,
  '',
  `【群通报·${stamp}·不是用户指令】`,
  `摘要：${summary}`,
  '',
  body,
  ''
].join('\n')

appendFileSync(FILE, L, 'utf8')
console.log(`已写入：${stamp} · ${name}`)
console.log(`信箱现在 ` + Math.round(readFileSync(FILE).length / 1024 * 10) / 10 + ' KB')
