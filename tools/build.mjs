// 构建：把 src 下的 ES 模块连同 three.js 打成一个 IIFE，内联进 HTML 模板，输出单文件。
// 用法：node tools/build.mjs [--entry src/main.js] [--template src/index.html] [--out index.html] [--no-minify]
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
};
const entry = resolve(root, opt('entry', 'src/main.js'));
const template = resolve(root, opt('template', 'src/index.html'));
const out = resolve(root, opt('out', 'index.html'));
const minify = !args.includes('--no-minify');

const result = await build({
  entryPoints: [entry],
  bundle: true,
  format: 'iife',
  minify,
  write: false,
  target: ['es2020'],
  legalComments: 'eof',
  logLevel: 'warning',
});

let js = result.outputFiles[0].text;
// 防止内联脚本被 HTML 解析器提前截断
js = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

const html = await readFile(template, 'utf8');
if (!html.includes('<!--BUNDLE-->')) throw new Error('模板缺少 <!--BUNDLE--> 占位符：' + template);
const final = html.replace('<!--BUNDLE-->', () => '<script>\n' + js + '\n</script>');
await writeFile(out, final, 'utf8');
console.log('built ' + out + ' (' + (Buffer.byteLength(final) / 1024).toFixed(0) + ' KB)');
