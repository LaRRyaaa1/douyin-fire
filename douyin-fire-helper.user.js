// ==UserScript==
// @name         抖音续火花助手
// @namespace    https://local/douyin-fire
// @version      0.1.0
// @description  每天给指定好友自动发一条消息，保持聊天火花。支持多好友、每日去重、干跑模式。
// @author       you
// @match        https://www.douyin.com/*
// @match        https://creator.douyin.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  /* ==================== 配置区（改这里） ==================== */
  const CONFIG = {
    // 好友昵称，必须和抖音里显示的名字一致
    friends: ['好友昵称A', '好友昵称B'],

    // 发什么。建议只发一个表情，最不容易被风控
    message: '🔥',

    // 允许执行的时间窗口（24 小时制，含头不含尾）
    window: [7, 23],

    // 每个好友之间的随机间隔（毫秒），别设太小
    minDelay: 4000,
    maxDelay: 9000,

    // true = 只走流程不真发，先干跑一遍确认能找到人
    dryRun: true,

    // 控制台打印细节
    debug: true,

    // 页面打开后延迟多久自动跑
    autoRunDelay: 3000,
  };
  /* ======================================================== */

  const TAG = '[续火]';
  const STATE_KEY = 'dyfire:sent';
  const log = (...a) => CONFIG.debug && console.log(TAG, ...a);
  const warn = (...a) => console.warn(TAG, ...a);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (a, b) => a + Math.floor(Math.random() * (b - a));
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  };

  /* ---------------- 基础工具 ---------------- */

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  }

  async function waitFor(fn, timeout = 8000, interval = 200) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try {
        const v = fn();
        if (v) return v;
      } catch (e) {
        /* ignore */
      }
      await sleep(interval);
    }
    return null;
  }

  function realClick(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const opts = { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window };
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      const E = t.startsWith('pointer') ? PointerEvent : MouseEvent;
      el.dispatchEvent(new E(t, opts));
    }
    return true;
  }

  // 找“文字正好是某几个字之一”的最小可见元素
  function findByText(texts, root = document.body, maxNodes = 6000) {
    const want = texts.map((t) => t.trim());
    const all = root.querySelectorAll('a,button,div,span,li,p,label');
    let best = null;
    let i = 0;
    for (const el of all) {
      if (++i > maxNodes) break;
      if (el.children.length > 3) continue;
      const t = (el.textContent || '').trim();
      if (!t || t.length > 24) continue;
      if (!want.some((w) => t === w || t.includes(w))) continue;
      if (!visible(el)) continue;
      if (!best || el.getBoundingClientRect().width * el.getBoundingClientRect().height <
        best.getBoundingClientRect().width * best.getBoundingClientRect().height) {
        best = el;
      }
    }
    return best;
  }

  function allInputs() {
    return [...document.querySelectorAll('input, textarea, [contenteditable="true"]')].filter(visible);
  }

  function findSearchInput() {
    const cands = allInputs().filter((el) => {
      const ph = (el.getAttribute('placeholder') || '') + (el.getAttribute('aria-label') || '');
      return /搜索|search/i.test(ph);
    });
    return cands[0] || null;
  }

  function findMessageInput() {
    // 私信输入框通常是页面里最大的一块 contenteditable，或者唯一的 textarea
    const eds = [...document.querySelectorAll('[contenteditable="true"]')].filter(visible);
    if (eds.length) {
      return eds.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return rb.width * rb.height - ra.width * ra.height;
      })[0];
    }
    const tas = [...document.querySelectorAll('textarea')].filter(visible);
    return tas[tas.length - 1] || null;
  }

  function findSendButton() {
    const btns = [...document.querySelectorAll('button,div,span,a')].filter(
      (el) => visible(el) && el.children.length <= 2 && (el.textContent || '').trim() === '发送'
    );
    return btns[0] || null;
  }

  /* ---------------- 输入 / 发送 ---------------- */

  function setText(el, text) {
    if (!el) return false;
    el.focus();
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    // contenteditable
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    let ok = false;
    try {
      ok = document.execCommand('insertText', false, text);
    } catch (e) {
      ok = false;
    }
    if (!ok) {
      el.textContent = text;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
    }
    return true;
  }

  function pressEnter(el) {
    for (const type of ['keydown', 'keypress', 'keyup']) {
      el.dispatchEvent(
        new KeyboardEvent(type, {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true,
        })
      );
    }
  }

  /* ---------------- 状态 ---------------- */

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      return obj.date === today() ? obj : { date: today(), done: [] };
    } catch (e) {
      return { date: today(), done: [] };
    }
  }

  function saveState(st) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(st));
    } catch (e) {
      /* ignore */
    }
  }

  /* ---------------- 主流程 ---------------- */

  async function ensureChatPanel() {
    if (findMessageInput() || findSearchInput()) return true;
    const tab = findByText(['私信', '消息']);
    if (tab) {
      log('点开私信面板', tab);
      realClick(tab);
      const ok = await waitFor(() => findMessageInput() || findSearchInput(), 5000);
      return !!ok;
    }
    return false;
  }

  async function openConversation(name) {
    const search = findSearchInput();
    if (!search) {
      warn('找不到搜索框，无法定位好友', name);
      return false;
    }
    realClick(search);
    await sleep(300);
    setText(search, name);
    await sleep(1200);

    const item = findByText([name]);
    if (!item) {
      warn('搜索后没找到好友：', name);
      return false;
    }
    realClick(item);
    const input = await waitFor(() => findMessageInput(), 6000);
    if (!input) {
      warn('点了好友但没出现输入框：', name);
      return false;
    }
    return true;
  }

  async function sendTo(name) {
    log('→ 处理好友', name);
    const opened = await openConversation(name);
    if (!opened) return false;

    const input = findMessageInput();
    if (!input) return false;

    realClick(input);
    await sleep(300);
    setText(input, CONFIG.message);
    await sleep(500);

    if (CONFIG.dryRun) {
      log('【干跑】本应发送：', CONFIG.message, '给', name);
      return true;
    }

    const btn = findSendButton();
    if (btn) {
      realClick(btn);
    } else {
      pressEnter(input);
    }
    await sleep(800);

    const left = (input.textContent || input.value || '').trim();
    if (left) {
      warn('发送后输入框没清空，可能没发出去：', name);
      return false;
    }
    log('✓ 已发送给', name);
    return true;
  }

  async function run(force = false) {
    log('开始检查…');
    if (!force) {
      const h = new Date().getHours();
      if (h < CONFIG.window[0] || h >= CONFIG.window[1]) {
        log('不在时间窗口内，跳过', h);
        return;
      }
    }
    if (!CONFIG.friends.length) {
      warn('还没配置好友名单（CONFIG.friends）');
      return;
    }

    const st = loadState();
    const pending = CONFIG.friends.filter((n) => !st.done.includes(n));
    if (!pending.length) {
      log('今天已经全部发过了');
      return;
    }
    log('待处理', pending.length, '个：', pending.join('、'));

    const ok = await ensureChatPanel();
    if (!ok) {
      warn('打不开私信面板，请确认已登录且网页版有私信入口');
      return;
    }

    for (const name of pending) {
      const success = await sendTo(name);
      if (success) {
        st.done.push(name);
        saveState(st);
      }
      await sleep(rand(CONFIG.minDelay, CONFIG.maxDelay));
    }
    log('本轮结束，今日完成：', loadState().done.join('、') || '无');
  }

  /* ---------------- 页面扫描（调选择器用） ---------------- */

  function scan() {
    console.log(TAG, '========== 页面扫描 ==========');
    const inputs = allInputs();
    console.log(TAG, '输入框/可编辑区：', inputs.length);
    inputs.forEach((el, i) => {
      console.log(
        TAG,
        `#${i}`,
        el.tagName,
        'placeholder=', el.getAttribute('placeholder'),
        'class=', String(el.className).slice(0, 120),
        'text=', (el.textContent || el.value || '').slice(0, 40)
      );
    });

    const sendBtns = [...document.querySelectorAll('button,div,span')].filter(
      (el) => visible(el) && (el.textContent || '').trim() === '发送'
    );
    console.log(TAG, '“发送”按钮：', sendBtns.length, sendBtns.map((e) => String(e.className).slice(0, 120)));

    const tabs = ['私信', '消息'].map((t) => ({ t, el: findByText([t]) }));
    tabs.forEach(({ t, el }) => console.log(TAG, `标签「${t}」：`, el ? '找到' : '没找到', el));

    console.log(TAG, 'URL =', location.href);
    console.log(TAG, '========== 扫描结束 ==========');
  }

  /* ---------------- 悬浮面板 ---------------- */

  function mountPanel() {
    if (document.getElementById('dyfire-panel')) return;
    const box = document.createElement('div');
    box.id = 'dyfire-panel';
    box.style.cssText = [
      'position:fixed', 'right:16px', 'bottom:16px', 'z-index:2147483647',
      'background:#151823', 'color:#e8e8ef', 'border:1px solid #3a3f55',
      'border-radius:10px', 'padding:10px', 'font:12px/1.6 -apple-system,sans-serif',
      'box-shadow:0 6px 24px rgba(0,0,0,.45)', 'width:150px',
    ].join(';');

    const mk = (label, fn, color) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = `display:block;width:100%;margin:4px 0;padding:6px;border-radius:6px;border:0;cursor:pointer;background:${color};color:#fff;font-size:12px;`;
      b.onclick = fn;
      return b;
    };

    box.append(
      mk('立即执行', () => run(true), '#e0453a'),
      mk('扫描页面', scan, '#2f6fd0'),
      mk('清空今日记录', () => {
        localStorage.removeItem(STATE_KEY);
        console.log(TAG, '已清空今日记录');
      }, '#555b70')
    );
    document.body.appendChild(box);
  }

  /* ---------------- 启动 ---------------- */

  mountPanel();
  setTimeout(() => run(false), CONFIG.autoRunDelay);
})();
