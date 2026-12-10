import { pageNames, quizPaths, testPath } from '../shared/links.mjs';
import { quizPageTitles } from './src/catalog.mjs';

export function quizRedirect(path) {
  const directory = path.replace(/\/index\.html$/, '/');
  if (directory === quizPaths.home + '/') return quizPaths.home;

  const oldPath = /^\/tests\/([a-z]+)(?:\/(quiz|result))?\/?$/.exec(path);
  if (oldPath && Object.hasOwn(pageNames, oldPath[1])) return testPath(oldPath[1], oldPath[2] || 'detail');

  const moved = quizPaths.home + directory;
  if (Object.hasOwn(quizPageTitles, moved)) return moved;
  if (Object.hasOwn(quizPageTitles, moved + '/')) return moved + '/';
  if (Object.hasOwn(quizPageTitles, path + '/')) return path + '/';
  return null;
}

export function staticResponse(request, files) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const url = new URL(request.url);
  const path = url.pathname;
  const redirect = quizRedirect(path);
  if (redirect) {
    url.pathname = redirect;
    return Response.redirect(url.href, 308);
  }
  if (path !== quizPaths.home && !path.endsWith('/') && Object.hasOwn(files, path + '/index.html')) {
    url.pathname += '/';
    return Response.redirect(url.href, 308);
  }
  const folder = path === quizPaths.home ? path + '/' : path;
  const filename = folder.endsWith('/') ? folder + 'index.html' : path;
  const found = Object.hasOwn(files, filename);
  const missing = path.startsWith(quizPaths.home + '/') ? files[quizPaths.home + '/404.html'] : null;
  const file = found ? files[filename] : missing || { type: 'text/plain; charset=utf-8', content: '页面未找到' };
  const headers = {
    'Content-Type': file.type,
    'Cache-Control': found && path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; img-src 'self' data:"
  };
  const body = request.method === 'HEAD' ? null : file.binary ? Uint8Array.from(atob(file.content), c => c.charCodeAt(0)) : file.content;
  return new Response(body, { status: found ? 200 : 404, headers });
}
