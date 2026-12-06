// 把当前页面结构导出来，用来校准选择器。跑一次即可。
import fs from 'node:fs';
import path from 'node:path';
import { launch, openDM, shot } from './actions.mjs';
import { DEBUG_DIR, ensureDirs, log, sleep } from './common.mjs';

ensureDirs();
log('启动 Chrome 并打开抖音…');
const { ctx, page } = await launch();

await sleep(5000);

const opened = await openDM(page);
log('尝试打开私信面板：', opened ? '成功' : '失败（可能需要手动点一下右上角私信）');

await sleep(2500);

const scan = await page.evaluate(() => window.__dyf && window.__dyf.scan());
const html = await page.content();
const png = await shot(page, 'discover');

fs.writeFileSync(path.join(DEBUG_DIR, 'scan.json'), JSON.stringify(scan, null, 2), 'utf8');
fs.writeFileSync(path.join(DEBUG_DIR, 'page.html'), html, 'utf8');

console.log('\n======== 扫描结果 ========');
console.log('URL      :', scan?.url);
console.log('标题     :', scan?.title);
console.log('登录按钮 :', scan?.loginBtn ? '有（还没登录）' : '无（看起来已登录）');
console.log('输入框   :', scan?.inputs?.length || 0, '个');
console.log('可编辑区 :', scan?.editors?.length || 0, '个');
console.log('发送按钮 :', scan?.sendButtons?.length || 0, '个');
console.log('\n-- 可编辑区详情 --');
(scan?.editors || []).forEach((e, i) => console.log(`#${i}`, e.tag, e.rect, 'cls=', e.cls));
console.log('\n-- 输入框详情 --');
(scan?.inputs || []).forEach((e, i) => console.log(`#${i}`, e.tag, 'ph=', e.ph, 'cls=', e.cls));
console.log('\n-- 标签命中 --');
(scan?.tabs || []).forEach((t) => console.log(`「${t.text}」:`, t.el ? `找到 ${t.el.tag} ${t.el.rect}` : '没找到'));
(scan?.attrHits || []).forEach((t) => console.log(`attr/${t.pattern}:`, t.el ? `${t.el.tag} ${t.el.rect}` : '没找到'));
console.log('\n已保存：');
console.log('  debug/scan.json');
console.log('  debug/page.html');
console.log('  ', path.basename(png));
console.log('==========================\n');

await ctx.close();
