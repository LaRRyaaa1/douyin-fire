# 抖音自动续火花

用 Playwright 驱动**本机已装的 Chrome**，每天定时给名单里的好友发一条消息，维持抖音火花（连续聊天天数）。

不下载额外浏览器、不上传任何数据、登录态只存在本地 `pc/profile/`。

| 方案 | 适合 | 状态 |
|---|---|---|
| **电脑端** [`pc/`](pc/README.md) | 无人值守、好友多、要日志和截图 | 已跑通，Windows 计划任务每天 20:00 |
| [`douyin-fire-helper.user.js`](douyin-fire-helper.user.js) | 不想占电脑，iPhone Safari + 油猴 | 备选，依赖手机网页版有私信入口 |

## 快速开始（电脑端）

```powershell
cd pc
npm install            # 只装 playwright-core，不下载浏览器
npm run login          # 扫码登录一次，登录态存进 profile/
npm run list           # 打印私信会话列表，核对名单里的昵称
npm run dry            # 空跑：逐个打开、输入、清空，不发送
npm run force          # 真发一轮
```

设成每天自动：右键 `pc\install-task.bat` → 以管理员身份运行（默认 20:00）。

配置全在 `pc/config.json`：

```json
{
  "friends": ["好友昵称A", "好友昵称B"],
  "message": "🔥",
  "timeWindow": [7, 23],
  "dryRun": false
}
```

## 关键实现

- 用 `launchPersistentContext` 带一个独立 Chrome profile，登录一次长期有效
- 私信面板、会话项、输入框、发送按钮全部走 `data-e2e` 属性，不看混淆的 class
- 发送判据是「输入框被清空」，不是「点到了按钮」
- **三级防误发**：等昵称水合 → 找不到就跳过 → 发送前核对聊天区标题
- 按天去重（`state.json`），重复运行不会重复发同一个人

## 已知限制

1. 电脑要开着、不能睡眠，任务到点才跑得起来
2. 火花通常要求**双方**当天都有互动，脚本只保证你这半边
3. 自动发消息违反抖音用户协议，一天一条表情是风险最低的玩法，但不为零
4. 抖音前端改版会让选择器失效，跑 `npm run discover` 重新校准

细节见 [`pc/README.md`](pc/README.md)。
