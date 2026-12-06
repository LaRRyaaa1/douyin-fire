# 电脑端无人值守续火花

用 Playwright 驱动**你本机已装好的 Chrome**，登录一次，之后每天定时给名单里的好友发一条消息。
不下载额外浏览器，登录态存在 `./profile`，不发任何数据到外部。

> 状态（2026-11-05 实测通过）：私信面板打开、会话定位、输入、真实发送均已跑通，
> 已对 `何磊鑫` 成功发出一条 🔥。

---

## 目录

```
pc/
├─ config.json        好友名单、消息内容、是否真发（唯一需要改的文件）
├─ login.mjs          扫码登录，只跑一次
├─ run.mjs            每日任务主体
├─ verify.mjs         空跑检查：打开面板 / 输入 / 找发送按钮，不发送
├─ calibrate.mjs      改版后重新导出面板结构
├─ discover.mjs       导出整页结构（备用）
├─ run.bat            给任务计划程序调用
├─ install-task.bat   一键注册每天 20:00 的定时任务
├─ check.mjs          环境自检（能不能启动 Chrome）
├─ profile/           Chrome 登录态（自动生成，别删）
├─ debug/             截图和 DOM 快照
└─ logs/              每日运行日志
```

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run login` | 扫码登录（只需一次） |
| `npm run list` | 只打印当前私信会话列表，核对名单拼写 |
| `npm run dry` | 干跑全部名单：逐个打开、输入、清空，**不发送** |
| `npm run force` | 立刻真发一轮 |
| `node run.mjs --friend "张三"` | 只处理一个人（默认遵守 `dryRun`） |
| `node run.mjs --send --friend "张三"` | 只给一个人真发 |

## 配置

`config.json`：

```json
{
  "friends": ["何磊鑫", "春朝"],
  "message": "🔥",
  "timeWindow": [7, 23],
  "minDelayMs": 4000,
  "maxDelayMs": 9000,
  "dryRun": true
}
```

- `friends`：必须和聊天列表里显示的昵称**完全一致**（含大小写和特殊字符，如 `𝑰𝑳𝑳𝑼𝑺𝑰𝑶𝑵`）。先用 `npm run list` 对照。
- `dryRun`：`true` 只演练不发送。确认没问题再改 `false`，或临时用 `npm run force`。
- `timeWindow`：每天只在这个时间区间内跑，防止凌晨发消息。`--force` 可绕过。
- 延迟：两条消息之间随机等 `minDelayMs`~`maxDelayMs`，别调太小。

## 设成每天自动

右键 `install-task.bat` → 以管理员身份运行，默认每天 20:00 触发 `run.bat`。

```powershell
schtasks /run /tn "DouyinFire"      # 立刻测试一次
schtasks /delete /tn "DouyinFire" /f # 删掉
```

`state.json` 记录当天已经发过谁，同一天重复运行不会重复发。

## 原理（选择器已写死，改版才会失效）

| 元素 | 选择器 |
|---|---|
| 顶栏「消息」入口 | `[data-e2e="im-entry"]` |
| 私信面板 | `[data-e2e="im-dialog"]` |
| 会话项 | `[data-e2e="conversation-item"]` |
| 会话名 | `[class*="ConversationItemtitle"]` |
| 面板内搜索框 | `[class*="LeftPanelHeadersearch"] input` |
| 输入框 | `[data-e2e="msg-input"] [contenteditable="true"]` |
| 发送按钮 | `.e2e-send-msg-btn` |

发送成功的判据是输入框被清空。

## 防误发机制（2026-11-06 事故后加的）

出过一次事故：面板刚打开时会话标题还是数字 UID，按名字找不到人，旧代码「退而求其次点第一条」，
结果 12 条消息全发进了同一个人的对话框。现在的规则：

1. **找不到就跳过，绝不点第一条**。名字对不上，这个人这一轮就不发。
2. **等昵称水合**。列表里还有纯数字标题时不开工（最多等 40 秒）。
3. **发前核对聊天区标题**。打开会话后读顶部标题，必须包含好友名，否则跳过。
4. **搜索框用 `fill` 写入**。`keyboard.type` 对抖音的 semi-input 无效（值不变、列表不动）。
5. 点击会话改为页面内派发事件 + 先 `scrollIntoView`，避免列表滚动容器导致的
   `Element is outside of the viewport`。

## 必须知道的限制

1. **电脑要开着、不能睡眠**。任务到点唤起 `run.bat`；机器睡了就跳过当天。电源设置里关掉自动睡眠。
2. **Chrome 窗口会弹出来**，跑的时候别抢焦点。整轮十几个好友约 2 分钟。
3. **火花是不是单方面发就够，要自己验一天**。抖音的火花通常要求双方当天都有互动，而且列表里有的会话带「重燃中 1/3」进度标记——说明它按天累计。如果第二天发现断了，那就得让对方也回一句，脚本解决不了。
4. **风控**。一天一条、只发一个表情风险最低，但仍然违反抖音用户协议，有被限流/封号的可能。别用主号试。
5. **改版会失效**。失效时跑 `npm run discover` 和 `node calibrate.mjs`，把 `debug/calibrate.json` 和截图发我，我重写选择器。

## 常见报错

| 现象 | 原因 | 处理 |
|---|---|---|
| `还没登录抖音` | profile 里没有登录态 | 重跑 `npm run login` |
| `打不开私信面板` | 网页版加载慢 / 没登录 | 手动开一次私信，或重跑 login |
| `会话列表里没有：X` | 昵称对不上 | `npm run list` 复制准确昵称 |
| `✗ 没发出去` | 发送按钮被遮挡 | 看 `debug/fail-*.png` |
| `spawn EPERM` | 在受限沙箱里跑 | 用普通终端 / 双击 `run.bat` |
