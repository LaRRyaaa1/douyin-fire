// 环境自检：确认能用本机 Chrome 启动浏览器
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
await page.setContent('<h1 id="x">ok</h1>');
const text = await page.textContent('#x');
console.log('Chrome 启动成功，版本：', browser.version());
console.log('页面读取测试：', text);
await browser.close();
