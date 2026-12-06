// 验证脚本：不开火，只确认「能定位会话 + 能输入 + 发送按钮存在」
import { launch, openDM, listConversations, openFriend, typeMessage, readEditor, clearEditor, shot } from './actions.mjs';
import { log, sleep } from './common.mjs';

const target = process.argv[2] || '';
const text = process.argv[3] || '测试一下，不用回';

const { ctx, page } = await launch({ headless: false });
log('打开抖音首页完成');

const ok = await openDM(page);
log('私信面板打开：', ok);
if (!ok) {
  await shot(page, 'verify-fail');
  await ctx.close();
  process.exit(1);
}

const names = await listConversations(page);
console.log('会话列表 (' + names.length + ')：');
names.forEach((n, i) => console.log(`  ${i + 1}. ${n}`));

const who = target || names[0];
log('目标会话：', who);
const opened = await openFriend(page, who);
log('进入会话：', opened, '当前标题：', await page.evaluate(() => window.__dyf.activeConv()));
await shot(page, 'verify-1-opened');

const typed = await typeMessage(page, text);
log('输入框内容：', JSON.stringify(typed));
await sleep(500);
await shot(page, 'verify-2-typed');

const btn = await page.evaluate(() => window.__dyf.describe(window.__dyf.sendBtn()));
log('发送按钮：', JSON.stringify(btn));

const cleared = await clearEditor(page);
log('清空后：(', JSON.stringify(cleared), ')');
await shot(page, 'verify-3-cleared');

log('10 秒后关闭');
await sleep(10000);
await ctx.close();
