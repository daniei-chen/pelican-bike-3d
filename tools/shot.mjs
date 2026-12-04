// 无头 Chrome 截图/验证工具。
// 用法：node tools/shot.mjs --html index.html --size 1280x720 --steps steps.json
//   --steps 可为 JSON 字符串或 JSON 文件路径；每步：{ eval?: "JS 表达式", wait?: 毫秒, shot?: "输出.png", key?: "按键", click?: [x,y] }
import { chromium } from 'playwright-core';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
};
const html = resolve(root, opt('html', 'index.html'));
const [w, h] = opt('size', '1280x720').split('x').map(Number);
const ready = opt('ready', 'window.__pelican && window.__pelican.ready === true');
const timeout = Number(opt('timeout', '120000'));
const gpuMode = opt('gpu', 'd3d11');
let stepsArg = opt('steps', null);
let steps = [{ wait: 500, shot: opt('out', 'shots/shot.png') }];
if (stepsArg) {
  let text = stepsArg;
  if (!text.trim().startsWith('[')) text = await readFile(resolve(root, text), 'utf8');
  steps = JSON.parse(text);
}

const gpuArgs = {
  d3d11: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  swiftshader: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  default: [],
}[gpuMode] ?? [];

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: [...gpuArgs, '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--hide-scrollbars'],
});
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error' || t === 'warning' || t === 'log') logs.push('[' + t + '] ' + m.text());
});
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + '\n' + (e.stack || '')));

let code = 0;
try {
  const qi = html.indexOf('?');
  const fileUrl = qi >= 0 ? pathToFileURL(html.slice(0, qi)).href + html.slice(qi) : pathToFileURL(html).href;
  await page.goto(fileUrl);
  await page.waitForFunction(ready, null, { timeout });
  for (const s of steps) {
    if (s.eval) {
      const r = await page.evaluate('(async () => { return (' + s.eval + '); })()');
      if (r !== undefined && r !== null) console.log('eval> ' + (typeof r === 'string' ? r : JSON.stringify(r)));
    }
    if (s.key) await page.keyboard.press(s.key);
    if (s.click) await page.mouse.click(s.click[0], s.click[1]);
    if (s.viewport) await page.setViewportSize({ width: s.viewport[0], height: s.viewport[1] });
    if (s.drag) {
      await page.mouse.move(s.drag[0], s.drag[1]);
      await page.mouse.down();
      await page.mouse.move(s.drag[2], s.drag[3], { steps: 10 });
      await page.mouse.up();
    }
    if (s.wheel) {
      await page.mouse.move(s.wheel[2] ?? 640, s.wheel[3] ?? 360);
      await page.mouse.wheel(s.wheel[0], s.wheel[1]);
    }
    if (s.wait) await page.waitForTimeout(s.wait);
    if (s.shot) {
      const p = resolve(root, s.shot);
      await mkdir(dirname(p), { recursive: true });
      await page.screenshot({ path: p });
      console.log('shot> ' + p);
    }
  }
} catch (e) {
  console.log('ERROR: ' + e.message);
  code = 1;
}
const uniq = [...new Set(logs)];
if (uniq.length) console.log(uniq.slice(0, 40).join('\n'));
await browser.close();
process.exit(code);
