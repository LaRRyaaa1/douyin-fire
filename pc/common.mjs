import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const PROFILE_DIR = path.join(ROOT, 'profile');
export const DEBUG_DIR = path.join(ROOT, 'debug');
export const LOG_DIR = path.join(ROOT, 'logs');
export const STATE_FILE = path.join(ROOT, 'state.json');
export const CONFIG_FILE = path.join(ROOT, 'config.json');

export function ensureDirs() {
  for (const d of [PROFILE_DIR, DEBUG_DIR, LOG_DIR]) {
    fs.mkdirSync(d, { recursive: true });
  }
}

export function loadConfig() {
  if (!fs.existsSync(CONFIG_FILE)) {
    const example = path.join(ROOT, 'config.example.json');
    if (fs.existsSync(example)) {
      fs.copyFileSync(example, CONFIG_FILE);
      console.log(`首次运行：已从 config.example.json 生成 config.json，请先填好友昵称。`);
    }
  }
  const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
  const cfg = JSON.parse(raw);
  cfg.friends = (cfg.friends || []).filter((s) => s && !s.startsWith('请填'));
  return cfg;
}

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadState() {
  try {
    const st = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (st.date === todayStr()) return st;
  } catch {
    /* ignore */
  }
  return { date: todayStr(), done: [] };
}

export function saveState(st) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 2), 'utf8');
}

export function log(...args) {
  const line = `[${new Date().toLocaleString('zh-CN', { hour12: false })}] ${args
    .map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
    .join(' ')}`;
  console.log(line);
  try {
    fs.appendFileSync(path.join(LOG_DIR, `${todayStr()}.log`), line + '\n', 'utf8');
  } catch {
    /* ignore */
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const rand = (a, b) => a + Math.floor(Math.random() * Math.max(1, b - a));
