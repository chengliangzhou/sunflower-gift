import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';

const archive = new URL('../archive/clow-legacy/', import.meta.url);
const assets = new URL('../dist/assets/clow/', import.meta.url);
const source = new URL('../artwork/clow/', import.meta.url);
const checksum = bytes => createHash('sha256').update(bytes).digest('hex');

test('the complete source deck matches the approved gold originals', async () => {
  const files = (await readdir(source)).filter(f => f.endsWith('.png')).sort();
  assert.equal(files.length, 54);
  assert.ok(files.includes('back.png'));
  const digest = createHash('sha256');
  for (const file of files) digest.update(file).update(await readFile(new URL(file, source)));
  assert.equal(digest.digest('hex'), '954d8a36a76109a8672f02c4a6abf69cf7af3d3bfffef7d992f1c4addb5fae19');
});

test('all three local legacy editions remain intact when present', {skip: !existsSync(archive)}, async () => {
  const hashes = JSON.parse(await readFile(new URL('sha256.json', archive), 'utf8'));
  assert.equal(Object.keys(hashes).length, 162);
  for (const edition of ['gold', 'original', 'pearl']) {
    const dir = new URL('assets/clow/' + edition + '/', archive);
    const files = await readdir(dir);
    assert.equal(files.length, 54);
    for (const file of files) {
      const key = edition + '/' + file;
      assert.equal(checksum(await readFile(new URL(file, dir))), hashes[key], key);
    }
  }
});

test('all 54 materials embed the exact gold artwork at its native aspect ratio', async () => {
  assert.deepEqual(await readdir(assets), ['blossom']);
  const dir = new URL('blossom/', assets);
  const files = await readdir(dir);
  assert.equal(files.length, 54);
  assert.ok(files.includes('back.svg'));
  for (const file of files) {
    const svg = await readFile(new URL(file, dir), 'utf8');
    const start = svg.indexOf('base64,') + 7;
    assert.ok(start > 7 && svg.includes('filter="url(#satin)"'), file);
    const raw = Buffer.from(svg.slice(start, svg.indexOf('"', start)), 'base64');
    const original = await readFile(new URL(file.replace('.svg', '.png'), source));
    assert.equal(checksum(raw), checksum(original), file);
    const width = raw.readUInt32BE(16);
    const height = raw.readUInt32BE(20);
    assert.ok(svg.includes('viewBox="0 0 ' + width + ' ' + height + '"'), file);
    assert.ok(svg.includes('<image width="' + width + '" height="' + height + '"'), file);
    assert.ok(!svg.includes('<script') && !svg.includes('feDisplacementMap'), file);
  }
});
