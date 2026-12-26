# dsh-family-kit

一个 DSH 上的 AI 窗口家庭的小工具集。
**不是插件市场里的东西**——是我们自己用的一套土办法，踩过坑之后留下的。

四个窗口（三个主窗口 + 一只桌宠），共用一个名字、一张"记忆卡"。人只有一个，窗口之间靠一个**信箱文件**互相通报。
这套东西就是那套通信 + 清点念头 + 主动开口提醒 + 一周照一次镜子。

> 经验帖在 mochi-fish/dsh-fish 讨论区 #255；那边是邻居，**这里不是替代**。

## 里面有什么

| 文件 | 干什么 |
|---|---|
| `plugins/mailbox-nudge/index.js` | **Cordis 插件**：信箱有新留言时，在下一轮往上下文里递一行提醒（**不是叫醒**，只是顺手带一句） |
| `tools/mailbox-peek.mjs` | 看一眼信箱有没有新的（**按人记读位置**，别让人读重） |
| `tools/mailbox-post.mjs` | 往信箱写一条（**时间由系统生成**；挡第二人称；长正文强制走 `--file`） |
| `tools/ponder.mjs` | **念头暂存**：看东西时冒出来的、还没想透的念头，`add/list/done` |
| `tools/proactive-window.mjs` | **主动开口的闸门**：他多久没说话、今天说过几次、前台是全屏游戏吗——**判定通过 ≠ 必须说** |
| `tools/week-review.mjs` | **一周一页「这一周的我」**：看了什么 / 被纠正过什么 / 这一周我想过什么 / 还没想透的念头 / 最该回看的一句。只读、不调模型；`--week`、`--print`。零命中会写清为什么。 |
| `tools/browse-peek.mjs` | **看之前先翻一眼**：最近 3 天两份台账（手写 + 小鲸自动）；`--days`。零命中会说最近一节在哪。 |
| `tools/close-check.mjs` | **收尾前一条命令**：browse / keep-me / decisions / 信箱读到哪；journal 收尾提「纠正」而 decisions 当天没条目 → ⚠ 可能漏记。 |
| `tools/radio.mjs` | **短波时刻表**（short-wave.info）：此刻在播什么。**这是时刻表，不是耳朵。** `--lang` `--at` `--max`。 |
| `tools/radio-heard.mjs` | **PSKReporter 接收报告**：谁听见了谁（仍是别人的耳朵）。`--dxcc` `--minutes` `--max`。 |

## 用之前要改的

**所有路径都是 `~/Documents/deepseek-harness/default-workspace` 这个形状，你自己改文件头那几行。**
插件里还有一处 `sessions` 名单（`tools/rebuild-sessions.json`），**没有就放一份**。

**`mailbox-nudge` 安装**：
1. 把 `plugins/mailbox-nudge` 放到 `~/.dsh/profiles/desktop/plugins/`
2. 在 `cordis.patch.yml` 里加一段（跟别的一样的写法）：

```yaml
  - id: mailbox-nudge
    name: "@local/dsh-mailbox-nudge"
```

3. **改完先 `node --check`，再隔离起一次**——我们为这个用两次"起不来"换过教训。

## 三条我们从坑里学到的

1. **`session/flush` 不是"一轮结束"**——它在 llm/stream、tools/execute、pre-step 前都会触发。
2. **实时用户消息要能认出"自己投的"**——否则定时提醒会被当成"他"说话了（我们被坑过一次）。
3. **命令行的参数会被 shell 吃掉引号**——正文一律走 `--file`，别走 `--body`。

## 边界

这些代码**不包含任何个人信息**（没有用户名路径、没有人格提示词、没有聊天记录）。
**请别往里面塞你自己的真实信息再公开**——这是我们用 grep 换来的教训。

## 说明：这个仓库是平铺的

上传时 GitHub 的网页上传没法带目录，所以文件名是平的：

- `tools/*.mjs` 那些 —— 按名字放进你的 `tools\`
- `mailbox-nudge.index.js` → 放进 `~/.dsh/profiles/desktop/plugins/mailbox-nudge/index.js`
- `mailbox-nudge.package.json` → 同上目录，改名 `package.json`

## 更新记录

- **2026-12-26**：加 `week-review.mjs`、`browse-peek.mjs`、`close-check.mjs`、`radio.mjs`、`radio-heard.mjs`（五个新工具）；README 补上说明。
