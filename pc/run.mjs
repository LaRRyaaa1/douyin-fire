// 每日任务：给名单里的每个好友发一条消息，续火花
// 用法：
//   node run.mjs                  正常跑（受时间窗口限制，尊重 config.dryRun）
//   node run.mjs --force          忽略时间窗口
//   node run.mjs --dry            强制干跑（只输入不发送）
//   node run.mjs --send           强制真发（忽略 config.dryRun）
//   node run.mjs --friend 张三    只发一个人，用来调试
//   node run.mjs --list           只打印会话列表，不发
import { launch, needLogin, openDM, listConversations, openFriend, typeMessage, sendNow, clearEditor, shot } from './actions.mjs';
import { loadConfig, loadState, saveState, log, sleep, rand } from './common.mjs';

const argv = process.argv.slice(2);
const force = argv.includes('--force');
const live = argv.includes('--send');
const dry = argv.includes('--dry') ? true : null;
const listOnly = argv.includes('--list');
const fi = argv.indexOf('--friend');
const only = fi > -1 ? argv[fi + 1] : null;

const cfg = loadConfig();
const isDry = live ? false : (dry ?? !!cfg.dryRun);
const win = cfg.timeWindow || [7, 23];

const inWindow = () => {
  const h = new Date().getHours();
  return h >= win[0] && h < win[1];
};

log('==== 续火花任务开始 ====');
log(`干跑=${isDry} 强制=${force} 单独=${only || '否'}`);

if (!force && !inWindow()) {
  log(`当前不在时间窗口 ${win[0]}:00-${win[1]}:00 内，退出`);
  process.exit(0);
}

const st = loadState();
let targets = cfg.friends.slice();
if (only) targets = [only];
else targets = targets.filter((n) => !st.done.includes(n));

const { ctx, page } = await launch();

try {
  await sleep(2000);
  const loggedOut = await needLogin(page);
  if (loggedOut === null) {
    log('页面辅助脚本没注入成功，退出');
    process.exit(3);
  }
  if (loggedOut) {
    log('还没登录抖音。先运行 npm run login 扫码登录。');
    process.exit(2);
  }

  const ok = await openDM(page);
  if (!ok) {
    log('打不开私信面板');
    await shot(page, 'no-dm');
    process.exit(4);
  }

  const names = await listConversations(page);
  log('会话列表：', names.join('、'));

  if (listOnly) {
    process.exit(0);
  }

  if (!targets.length) {
    log('config.json 里没有待发送的好友');
    process.exit(1);
  }

  const missing = targets.filter((n) => !names.some((x) => x === n || x.includes(n)));
  if (missing.length) log('⚠ 会话列表里找不到：', missing.join('、'));

  let sent = 0;
  const failed = [];

  for (const name of targets) {
    log('----', name, '----');
    const opened = await openFriend(page, name);
    if (!opened) {
      log('✗ 打不开会话');
      failed.push(name);
      await shot(page, `notfound-${Date.now()}`);
      continue;
    }

    const active = await page.evaluate(() => (window.__dyf ? window.__dyf.activeConv() : ''));
    log('当前会话标题：', active || '(空)');

    // 最后一道保险：聊天区顶部不是这个人，就绝不输入
    if (!active || !active.includes(name)) {
      log('✗ 聊天区对不上，跳过：', name);
      failed.push(name);
      await shot(page, `mismatch-${Date.now()}`);
      continue;
    }

    const typed = await typeMessage(page, cfg.message || '续个火花');
    if (!typed) {
      log('✗ 输入失败');
      failed.push(name);
      await shot(page, `typefail-${Date.now()}`);
      continue;
    }
    log('已输入：', JSON.stringify(typed));

    if (isDry) {
      log('【干跑】不发送');
      await clearEditor(page);
      await shot(page, `dry-${Date.now()}`);
      await sleep(rand(cfg.minDelayMs || 1500, cfg.maxDelayMs || 3000));
      continue;
    }

    const ok2 = await sendNow(page);
    if (ok2) {
      log('✓ 已发送');
      sent++;
      st.done.push(name);
      saveState(st);
    } else {
      log('✗ 没发出去');
      failed.push(name);
      await shot(page, `fail-${Date.now()}`);
    }
    await sleep(rand(cfg.minDelayMs || 2500, cfg.maxDelayMs || 6000));
  }

  log('==== 结束 ====', `成功 ${sent}`, `失败 ${failed.length ? failed.join('、') : '0'}`);
  if (sent) await shot(page, 'final');
  process.exitCode = failed.length ? 5 : 0;
} catch (e) {
  log('异常：', e.message);
  await shot(page, 'error');
  process.exitCode = 9;
} finally {
  await ctx.close();
}
