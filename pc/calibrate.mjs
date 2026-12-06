// 校准脚本：打开私信面板 -> 点开一个会话 -> 导出右侧聊天区结构
import fs from 'node:fs';
import path from 'node:path';
import { launch, openDM, dmOpen, shot } from './actions.mjs';
import { DEBUG_DIR, ensureDirs, log, sleep } from './common.mjs';

ensureDirs();

const { ctx, page } = await launch({ headless: false, url: 'https://www.douyin.com/' });
log('已打开抖音首页');

const report = { steps: [] };
const push = (o) => {
  report.steps.push(o);
  console.log(JSON.stringify(o));
};

// ---------- 1. 打开私信面板 ----------
const opened = await openDM(page);
push({ step: 'openDM', ok: opened });
push({ step: 'shot', file: await shot(page, 'cal-1-open') });

const list = await page.evaluate(() => {
  const d = document.querySelector('[data-e2e="im-dialog"]');
  if (!d) return { found: false };
  const r = d.getBoundingClientRect();
  return { found: true, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] };
});
push({ step: 'dialog', list });

const conv = page.locator('[data-e2e="conversation-item"]');
let convCount = 0;
let waited = 0;
for (let i = 0; i < 60; i++) {
  convCount = await conv.count();
  waited = i * 500;
  if (convCount > 0) break;
  await sleep(500);
}
push({ step: 'conversation-count', count: convCount, waitedMs: waited });

const names = [];
for (let i = 0; i < Math.min(convCount, 12); i++) {
  const t = await conv.nth(i).innerText().catch(() => '');
  names.push(t.replace(/\n+/g, ' | ').slice(0, 60));
}
push({ step: 'conversation-names', names });

// ---------- 2. 点第一个会话 ----------
if (convCount) {
  await conv.first().click({ force: true }).catch((e) => log('会话点击失败', e.message));
  await sleep(3000);
}
push({ step: 'shot', file: await shot(page, 'cal-2-chat') });

// ---------- 3. 扫描聊天区 ----------
const chat = await page.evaluate(() => {
  const out = { editables: [], sendBtns: [], buttons: [], imgs: 0, texts: [] };

  document.querySelectorAll('[contenteditable="true"],[contenteditable=""],textarea').forEach((el) => {
    const r = el.getBoundingClientRect();
    out.editables.push({
      tag: el.tagName,
      cls: String(el.className).slice(0, 80),
      rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      ph: el.getAttribute('data-placeholder') || el.getAttribute('placeholder') || '',
      text: (el.innerText || '').slice(0, 40),
    });
  });

  document.querySelectorAll('button,[role="button"],div,span').forEach((el) => {
    const t = (el.innerText || '').trim();
    if (el.children.length === 0 && t && t.length <= 4) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.width < 160 && r.height > 0 && r.height < 60 && r.bottom > 300) {
        out.texts.push({ t, tag: el.tagName, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] });
      }
    }
  });
  return out;
});
push({ step: 'chat-scan', chat });

const dlgHtml = await page.evaluate(() => {
  const d = document.querySelector('[data-e2e="im-dialog"]');
  return d ? d.outerHTML : '';
});
if (dlgHtml) {
  fs.writeFileSync(path.join(DEBUG_DIR, 'dialog.html'), dlgHtml, 'utf8');
  log('已保存 debug/dialog.html，长度', dlgHtml.length);
}

fs.writeFileSync(path.join(DEBUG_DIR, 'calibrate.json'), JSON.stringify(report, null, 2), 'utf8');
log('报告已写入 debug/calibrate.json；60 秒后自动关闭');
await sleep(60000);
await ctx.close();
