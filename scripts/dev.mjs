import {createServer} from 'node:http';
import {readFile, realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const defaultRoot = fileURLToPath(new URL('../dist/', import.meta.url));
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png'
};

function isInside(root, file) {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

export function createDevServer(root = defaultRoot) {
  const directory = path.resolve(root);
  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, {'Allow': 'GET, HEAD'}).end('Method not allowed');
      return;
    }
    try {
      let pathname;
      try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
      catch { response.writeHead(400).end('Bad request'); return; }
      if (pathname.includes('\0')) { response.writeHead(400).end('Bad request'); return; }
      const requestedFile = path.resolve(directory, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!isInside(directory, requestedFile)) { response.writeHead(403).end('Forbidden'); return; }
      const [actualRoot, actualFile] = await Promise.all([realpath(directory), realpath(requestedFile)]);
      if (!isInside(actualRoot, actualFile)) { response.writeHead(403).end('Forbidden'); return; }
      const content = await readFile(actualFile);
      response.writeHead(200, {
        'Content-Type': contentTypes[path.extname(actualFile)] || 'application/octet-stream',
        'Content-Length': content.length
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch (error) {
      const status = error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EISDIR' ? 404 : 500;
      response.writeHead(status).end(status === 404 ? 'Not found' : 'Unable to read file');
    }
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.PORT || 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT must be an integer between 1 and 65535.');
    process.exitCode = 1;
  } else {
    await import('./clow-material.mjs');
    const server = createDevServer();
    server.on('error', error => {
      console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Set PORT to another number and retry.` : error.message);
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () => {
      console.log(`Local:   http://127.0.0.1:${port}/`);
      console.log(`Preview: http://127.0.0.1:${port}/?preview=1`);
      console.log('Press Ctrl+C to stop. Refresh the browser after editing files.');
    });
    process.once('SIGINT', () => { server.close(); server.closeAllConnections(); });
    process.once('SIGTERM', () => { server.close(); server.closeAllConnections(); });
  }
}
