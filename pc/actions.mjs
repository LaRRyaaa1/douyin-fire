import { chromium } from 'playwright-core';
import path from 'node:path';
import { PROFILE_DIR, DEBUG_DIR, ensureDirs, sleep, log } from './common.mjs';
import { PAGE_HELPERS } from './page-scripts.mjs';

const STEALTH = `Object.defineProperty(navigator, 'webdriver', { get: () => undefined });`;
const HOME = 'https://www.douyin.com/';

export const CONV_SEL = '[data-e2e="conversation-item"]';
export const EDITOR_SEL = '[data-e2e="msg-input"] [contenteditable="true"]';
export const SEND_SEL = '.e2e-send-msg-btn';

export async function launch({ headless = false, url = HOME } = {}) {
  ensureDirs();
  const ctx = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: 'chrome',
    headless,
    viewport: null,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    args: [
      '--start-maximized',
      '--disable-blink-features=AutomationControlled',
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });
  await ctx.addInitScript({ content: STEALTH });
  await ctx.addInitScript({ content: PAGE_HELPERS });
  const page = ctx.pages()[0] || (await ctx.newPage());
  if (url) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => log('goto 失败', e.message));
  }
  return { ctx, page };
}

// 返回 true=未登录，false=已登录，null=注入脚本没生效
export async function needLogin(page) {
  return page.evaluate(() => (window.__dyf ? !!window.__dyf.scan().loginBtn : null));
}

export async function dmOpen(page) {
  return page.evaluate(() => !!(window.__dyf && window.__dyf.dmReady()));
}

// 打开私信面板并等会话列表加载出来
export async function openDM(page, { timeout = 40000 } = {}) {
  if (!(await dmOpen(page))) {
    await page.waitForSelector('[data-e2e="im-entry"]', { timeout: 40000 }).catch(() => log('等待 im-entry 超时'));
    const entry = page.locator('[data-e2e="im-entry"]').first();
    if (await entry.count()) {
      await entry.hover({ force: true }).catch(() => {});
      await sleep(400);
      if (!(await dmOpen(page))) await entry.click({ force: true }).catch((e) => log('点击 im-entry 失败', e.message));
    } else {
      await page.evaluate(() => {
        const p = [...document.querySelectorAll('p,span,div')].find(
          (e) => e.textContent.trim() === '消息' && e.getBoundingClientRect().width > 0
        );
        p && p.click();
      });
    }
    for (let i = 0; i < 60 && !(await dmOpen(page)); i++) await sleep(200);
  }

  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const ready = await page.evaluate(() => (window.__dyf ? window.__dyf.convNamesReady() : false));
    if (ready) return true;
    await sleep(500);
  }
  // 超时也不再硬闯：列表还在显示 UID 就意味着匹配不可靠，让上层跳过所有人
  const n = await page.evaluate(() => (window.__dyf ? window.__dyf.convItems().length : 0));
  log('⚠ 会话列表 40 秒内没有加载出昵称，当前条目数：', n);
  return false;
}

export async function listConversations(page) {
  return page.evaluate(() => (window.__dyf ? window.__dyf.convNames() : []));
}

// 清空左侧会话搜索框
async function clearDmSearch(page) {
  const si = page.locator('[class*="LeftPanelHeadersearch"] input').first();
  if ((await si.count()) && (await si.inputValue().catch(() => ''))) {
    // fill 才能触发 React 的 onChange；keyboard.type 对 semi-input 无效
    await si.fill('').catch(() => {});
    await sleep(600);
  }
}

// 点开某个好友的会话：先列表里找，找不到就用搜索框；都找不到就失败，绝不乱点
export async function openFriend(page, name) {
  await clearDmSearch(page);

  // 点开后列表会重排、昵称也会从 UID 水合成真名，所以匹配要带重试
  const findOnce = () =>
    page.evaluate((n) => {
      const items = window.__dyf.convItems();
      const exact = items.findIndex((e) => window.__dyf.convTitle(e) === n);
      if (exact >= 0) return exact;
      return items.findIndex((e) => {
        const t = window.__dyf.convTitle(e);
        return !!t && !/^\d{6,}$/.test(t) && t.includes(n);
      });
    }, name);

  const findWithRetry = async (tries, gap) => {
    for (let i = 0; i < tries; i++) {
      const i2 = await findOnce();
      if (i2 >= 0) return i2;
      await sleep(gap);
    }
    return -1;
  };

  let idx = await findWithRetry(8, 400);

  if (idx < 0) {
    const si = page.locator('[class*="LeftPanelHeadersearch"] input').first();
    if (await si.count()) {
      await si.fill(name).catch((e) => log('搜索框写入失败', e.message));
      idx = await findWithRetry(15, 500); // 搜索后仍严格匹配，搜不到就是搜不到
    }
  }

  if (idx < 0) {
    log('✗ 找不到会话：', name);
    await clearDmSearch(page);
    return false;
  }

  const title = await page.evaluate((i) => {
    const it = window.__dyf.convItems()[i];
    return it ? window.__dyf.convTitle(it) : '';
  }, idx);
  if (!title) {
    log('✗ 会话标题为空，跳过：', name);
    await clearDmSearch(page);
    return false;
  }

  // 用页面内点击（先滚到可视区再派发事件），避免 Playwright 因列表滚动容器报
  // "Element is outside of the viewport"
  const clicked = await page.evaluate((i) => {
    const el = window.__dyf.convItems()[i];
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    return window.__dyf.hit(el);
  }, idx);
  if (!clicked) {
    log('✗ 点击会话失败：', name);
    await clearDmSearch(page);
    return false;
  }

  // 必须确认聊天区真的切到了这个人，否则不算成功
  let ok = false;
  let active = '';
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const st = await page.evaluate(() => ({ hasEditor: !!window.__dyf.editor(), active: window.__dyf.activeConv() }));
    active = st.active;
    if (st.hasEditor && active && active.includes(title)) {
      ok = true;
      break;
    }
  }
  if (!ok) log('✗ 聊天区没切过去，当前：', active || '(空)', '目标：', title);

  await clearDmSearch(page);
  return ok;
}

export async function typeMessage(page, text) {
  const ed = page.locator(EDITOR_SEL).first();
  if (!(await ed.count())) {
    log('找不到输入框');
    return false;
  }
  await ed.click();
  await sleep(200);
  await page.keyboard.type(text, { delay: 60 });
  await sleep(300);
  return (await readEditor(page)) || null;
}

export async function readEditor(page) {
  return page.evaluate(() => (window.__dyf ? window.__dyf.editorText() : ''));
}

export async function clearEditor(page) {
  const ed = page.locator(EDITOR_SEL).first();
  await ed.click().catch(() => {});
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await sleep(200);
  return readEditor(page);
}

// 发送：优先点橙色发送按钮，失败再回车
export async function sendNow(page) {
  const btn = page.locator(SEND_SEL).first();
  if (await btn.count()) {
    await btn.click({ force: true }).catch((e) => log('点发送按钮失败', e.message));
  } else {
    await page.locator(EDITOR_SEL).first().click({ force: true }).catch(() => {});
    await page.keyboard.press('Enter');
  }
  for (let i = 0; i < 20; i++) {
    await sleep(250);
    const t = await readEditor(page);
    if (!t) return true; // 输入框清空 = 已发出
  }
  return false;
}

export async function shot(page, tag) {
  ensureDirs();
  const f = path.join(DEBUG_DIR, `${tag}-${Date.now()}.png`);
  await page.screenshot({ path: f, fullPage: false }).catch(() => {});
  return f;
}
