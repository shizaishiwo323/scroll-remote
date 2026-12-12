// A minimal headless-Chrome driver (no dependencies, Node ≥ 22): open(url) → {evaluate, send, until, logs, close}.
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const PATHS = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function open(url, {width = 1600, height = 1000} = {}) {
  const exe = PATHS.find(p => p && existsSync(p)); if (!exe) throw new Error('Chrome not found; set the CHROME environment variable to its path');
  const dir = mkdtempSync(join(tmpdir(), 'sr-chrome-'));            // its own profile, removed afterwards
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--window-size=${width},${height}`, 'about:blank'], {stdio: 'ignore'});
  const pf = join(dir, 'DevToolsActivePort'); for (let i = 0; i < 150 && !existsSync(pf); i++) await sleep(100); await sleep(200);
  const port = readFileSync(pf, 'utf8').split('\n')[0], page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(), logs = []; let n = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = e => {
    const m = JSON.parse(e.data), p = m.params;
    if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') logs.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') logs.push(p.args.map(a => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++n, {ok, no}); ws.send(JSON.stringify({id: n, method, params})); });
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false}); await send('Page.navigate', {url});
  return {
    send, evaluate, logs, sleep,
    async until(expr, ms = 20000) { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (await evaluate(expr).catch(() => false)) return; throw new Error('timeout: ' + expr + '\n' + logs.join('\n')); },
    async close() { await Promise.race([send('Browser.close').catch(() => {}), sleep(2000)]); proc.kill(); for (let i = 0; i < 10; i++) { await sleep(300); try { rmSync(dir, {recursive: true, force: true}); break; } catch (e) {} } },
  };
}
