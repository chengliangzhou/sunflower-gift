import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createDevServer} from '../scripts/dev.mjs';

const server = createDevServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;

test.after(() => { server.closeAllConnections(); server.close(); });

test('entry page and local assets are available without external services', async () => {
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /小葵的生日邮局/);
  const references = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)]
    .map(match => match[1]).filter(value => value !== './' && new URL(value, origin).origin === origin);
  for (const reference of references) {
    const response = await fetch(new URL(reference, origin));
    assert.equal(response.status, 200, reference);
    await response.arrayBuffer();
  }
});

test('the gallery and generated artwork are served but source and archive stay private', async () => {
  const gallery = await fetch(origin + '/finish.html');
  assert.equal(gallery.status, 200);
  const html = await gallery.text();
  const ids = html.match(/const ids='([^']+)'/)[1].split(' ');
  assert.equal(new Set(ids).size, 54);
  for (const id of ids) {
    const card = await fetch(origin + '/assets/clow/blossom/' + id + '.svg', {method: 'HEAD'});
    assert.equal(card.status, 200, id);
    assert.match(card.headers.get('content-type'), /^image\/svg\+xml/);
  }
  for (const path of ['/artwork/clow/back.png', '/archive/clow-legacy/finish.html']) {
    assert.equal((await fetch(origin + path)).status, 404);
  }
});

test('server handles HEAD, missing files and unsupported methods', async () => {
  const head = await fetch(origin, {method: 'HEAD'});
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await fetch(origin + '/missing')).status, 404);
  assert.equal((await fetch(origin, {method: 'POST'})).status, 405);
});

test('server rejects malformed URLs and encoded traversal outside dist', async () => {
  assert.equal((await fetch(origin + '/%ZZ')).status, 400);
  assert.equal((await fetch(origin + '/%00')).status, 400);
  const traversal = await fetch(origin + '/..%2fpackage.json');
  assert.equal(traversal.status, 403);
  assert.equal((await fetch(origin + '/.git/config')).status, 404);
});

test('both spell layers and the wand load as standalone SVGs with a valid cursor hotspot', async () => {
  const style = await (await fetch(origin + '/companions.css')).text();
  const [, url, x, y] = style.match(/cursor:\s*url\('([^']+)'\)\s+(\d+)\s+(\d+)/);
  for (const path of ['assets/magic-circle.svg', 'assets/sun-moon.svg', url]) {
    const file = await fetch(new URL(path, origin));
    assert.equal(file.status, 200);
    assert.match(file.headers.get('content-type'), /^image\/svg\+xml/);
    const svg = await file.text();
    assert.doesNotMatch(svg, /<(?:image|script)\b/);
    for (const [, ref] of svg.matchAll(/(?:url\(#|href="#)([\w-]+)/g)) {
      assert.ok(svg.includes('id="' + ref + '"'), path + ' missing ' + ref);
    }
    if (url === path) {
      const [, width, height] = svg.match(/width="(\d+)" height="(\d+)"/);
      assert.ok(+x < +width && +y < +height);
      assert.ok(svg.includes('translate(' + x + ' ' + y + ')'));
    } else assert.match(svg, /viewBox="-500 -500 1000 1000"/);
  }
});
