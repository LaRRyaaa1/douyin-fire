// 一次性登录：打开浏览器，用手机扫码登录抖音，登录态会存进 ./profile
import { launch, needLogin } from './actions.mjs';
import { log, sleep } from './common.mjs';

log('启动 Chrome…');
const { ctx, page } = await launch();

log('请在弹出的窗口里登录抖音（右上角「登录」→ 扫码）。');
log('登录成功后本程序会自动关闭，最多等 10 分钟。');

const deadline = Date.now() + 10 * 60 * 1000;
let last = '';
while (Date.now() < deadline) {
  await sleep(3000);
  const st = await needLogin(page).catch(() => null);
  if (!st) continue;
  const line = `状态：登录按钮=${st.hasLoginBtn} 输入框=${st.editors}`;
  if (line !== last) {
    log(line);
    last = line;
  }
  if (!st.hasLoginBtn) {
    log('检测到已登录，3 秒后关闭浏览器。');
    await sleep(3000);
    break;
  }
}

await ctx.close();
log('完成。接下来运行 npm run discover 把页面结构导出来。');
