// 注入到页面里的辅助函数，随每次导航自动执行
// 选择器依据 2026-11 抖音网页版（im-saas 组件）实测结构
export const PAGE_HELPERS = String.raw`
if (!window.__dyf) {
  window.__dyf = (function () {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
    const all = (sel, root) => Array.from((root || document).querySelectorAll(sel));

    function visible(el) {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      const s = getComputedStyle(el);
      return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) !== 0;
    }

    // 真实的点击序列，React / Slate 的合成事件也能收到
    function hit(el) {
      if (!el) return false;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      const o = { bubbles: true, cancelable: true, view: window,
                  clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
        const E = t.startsWith('pointer') ? PointerEvent : MouseEvent;
        el.dispatchEvent(new E(t, o));
      }
      return true;
    }

    function findText(texts, opts) {
      opts = opts || {};
      const maxKids = opts.maxKids == null ? 3 : opts.maxKids;
      const maxLen = opts.maxLen == null ? 30 : opts.maxLen;
      const contains = opts.contains !== false;
      const want = texts.map(norm);
      let best = null, bestArea = Infinity;
      for (const el of all('a,button,div,span,li,p,label,em,i')) {
        if (el.children.length > maxKids) continue;
        const t = norm(el.textContent);
        if (!t || t.length > maxLen) continue;
        if (!want.some((w) => t === w || (contains && t.includes(w)))) continue;
        if (!visible(el)) continue;
        const r = el.getBoundingClientRect();
        const area = r.width * r.height;
        if (area < bestArea) { best = el; bestArea = area; }
      }
      return best;
    }

    function findByAttr(pattern) {
      const re = new RegExp(pattern, 'i');
      let best = null, bestArea = Infinity;
      for (const el of all('a,button,div,span,[role="button"],svg')) {
        if (!visible(el)) continue;
        const sig = [el.getAttribute('aria-label'), el.getAttribute('title'),
                     el.getAttribute('data-e2e'), el.className]
                     .filter((x) => typeof x === 'string').join(' ');
        if (!re.test(sig)) continue;
        const r = el.getBoundingClientRect();
        const area = r.width * r.height;
        if (area < bestArea) { best = el; bestArea = area; }
      }
      return best;
    }

    // ---------- 私信面板 ----------
    const dialog = () => document.querySelector('[data-e2e="im-dialog"]');

    function dmReady() {
      const d = dialog();
      if (!d) return false;
      const r = d.getBoundingClientRect();
      return r.width > 100 && r.height > 100;
    }

    const convItems = () => all('[data-e2e="conversation-item"]').filter((el) => el.isConnected);

    // 只认标题元素；拿不到就返回空串，绝不退化成整行文本（加载中整行是 UID）
    function convTitle(item) {
      if (!item) return '';
      const t = item.querySelector('[class*="ConversationItemtitle"]:not([class*="Wrapper"])');
      return t ? norm(t.textContent) : '';
    }

    // 列表是否已经加载出真名字（全部标题都非空、且都不是纯数字 UID）
    function convNamesReady() {
      const titles = convItems().map(convTitle);
      if (!titles.length) return false;
      return titles.every((t) => t && !/^\d{6,}$/.test(t));
    }

    function convNames() {
      return convItems().map(convTitle);
    }

    // 精确名字优先，其次包含匹配
    function findConv(name) {
      const want = norm(name);
      const items = convItems();
      let hitEl = items.find((el) => convTitle(el) === want);
      if (!hitEl) hitEl = items.find((el) => convTitle(el).includes(want));
      return hitEl || null;
    }

    function convSearchInput() {
      const d = dialog();
      if (!d) return null;
      return d.querySelector('[class*="LeftPanelHeadersearch"] input, [class*="im-saas-input"] input') || null;
    }

    // ---------- 聊天区 ----------
    function editor() {
      const d = dialog() || document;
      return d.querySelector('[data-e2e="msg-input"] [contenteditable="true"]')
        || d.querySelector('.messageEditorinputArea[contenteditable="true"]')
        || d.querySelector('[data-slate-editor="true"]');
    }

    function sendBtn() {
      const d = dialog() || document;
      return d.querySelector('.e2e-send-msg-btn') || d.querySelector('[class*="publishBtn"]');
    }

    function editorText() {
      const el = editor();
      if (!el) return '';
      return norm(el.innerText || '').replace(/\u200b/g, '').trim();
    }

    // 聊天区顶部当前会话名
    function activeConv() {
      const d = dialog();
      if (!d) return '';
      const t = d.querySelector('[class*="Header"] [class*="title"], [class*="ChatHeader"]');
      return norm(t ? t.textContent : '').slice(0, 40);
    }

    function describe(el) {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName,
        cls: String(el.className || '').slice(0, 120),
        text: norm(el.textContent).slice(0, 40),
        ph: el.getAttribute('data-placeholder') || el.getAttribute('placeholder'),
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      };
    }

    function scan() {
      const d = dialog();
      return {
        url: location.href,
        loginBtn: describe(findText(['登录', '立即登录'], { maxLen: 8 })),
        dmReady: dmReady(),
        dmRect: d ? describe(d).rect : null,
        convCount: convItems().length,
        convNames: convNames().slice(0, 30),
        editor: describe(editor()),
        sendBtn: describe(sendBtn()),
        activeConv: activeConv(),
        editorText: editorText(),
      };
    }

    return { visible, hit, findText, findByAttr, dialog, dmReady, convItems, convTitle,
             convNames, convNamesReady, findConv, convSearchInput, editor, sendBtn, editorText,
             activeConv, describe, scan };
  })();
}
`;
