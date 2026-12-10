import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import { quizPageTitles } from './src/catalog.mjs';

export async function buildFrontend() {
  await build({ configFile: fileURLToPath(new URL('./vite.config.mjs', import.meta.url)) });
  const out = new URL('./dist/', import.meta.url);
  const shell = await readFile(new URL('test/index.html', out), 'utf8');
  for (const [path, title] of Object.entries(quizPageTitles)) {
    const target = new URL(path.slice(1) + (path.endsWith('/') ? 'index.html' : ''), out);
    await mkdir(new URL('./', target), { recursive: true });
    const html = shell.replace('<title>万象测验馆</title>', '<title>' + title + ' · 万象测验馆</title>');
    await writeFile(target, html);
  }
  await writeFile(new URL('test/404.html', out), shell.replace('<title>万象测验馆', '<title>页面未找到 · 万象测验馆'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buildFrontend();
