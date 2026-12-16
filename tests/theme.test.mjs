import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createApp} from './helpers/app-harness.mjs';

function musicApp() {
  const app = createApp();
  const theme = app.elements.get('theme');
  const label = () => app.elements.get('music-label').textContent;
  const notice = app.elements.get('music-notice');
  const toggle = () => app.click('music-button');
  theme.paused = true;
  theme.play = async () => { theme.paused = false; };
  theme.pause = () => { theme.paused = true; };
  theme.load = () => {};
  return {app, theme, label, notice, toggle};
}

test('the online theme is opt-in, loops, pauses on hide and does not auto-resume', async () => {
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /<audio id="theme" loop preload="none" src="https:\/\/music\.163\.com\/song\/media\/outer\/url\?id=28762528\.mp3"/);
  const {app, theme, toggle, label} = musicApp();
  const started = toggle();
  assert.equal(label(), '连接中');
  await started;
  assert.equal(label(), '暂停音乐');
  assert.equal(app.pendingTimers, 0);
  app.hide();
  app.hide(false);
  assert.equal(theme.paused, true);
  assert.equal(label(), '播放主题曲');
});

test('cancelling a slow start ignores late completion without blocking the draw', async () => {
  const {app, theme, label, notice, toggle} = musicApp();
  let resolvePlay;
  theme.play = () => new Promise(resolve => { resolvePlay = resolve; });
  const pending = toggle();
  app.click('next');
  assert.equal(app.elements.get('selection-number').textContent, '02 / 10');
  toggle();
  resolvePlay();
  await pending;
  assert.equal(label(), '播放主题曲');
  assert.equal(app.pendingTimers, 0);
  assert.equal(notice.hidden, true);
});

test('a blocked stream or timeout offers retry, then plays on a fresh request', async () => {
  const {app, theme, label, notice, toggle} = musicApp();
  const play = theme.play;
  theme.play = () => Promise.reject(new Error('unavailable'));
  await toggle();
  assert.equal(notice.hidden, false);
  assert.equal(label(), '重新播放');
  theme.play = () => new Promise(() => {});
  toggle();
  app.advance(18000);
  assert.equal(label(), '重新播放');
  theme.play = play;
  await toggle();
  assert.equal(notice.hidden, true);
  assert.equal(label(), '暂停音乐');
  toggle();
  assert.equal(theme.paused, true);
  assert.equal(app.pendingTimers, 0);
});

test('the new date covers the page, letter and download and the portrait is never loaded', async () => {
  const [html, css, js] = await Promise.all(['index.html', 'styles.css', 'app.js'].map(f =>
    readFile(new URL('../dist/' + f, import.meta.url), 'utf8')));
  assert.doesNotMatch(html + css + js, /农历|十一月廿六|十一月二十六|twilight\.png/);
  assert.equal((html.match(/11-26/g) || []).length, 3);
  assert.match(js, /周小葵 · 11-26/);
});

test('opening the letter of a drawn gift reuses its actual face on the seal', () => {
  const app = createApp({preview: true});
  app.click('previous');
  app.click('draw-button');
  app.flush();
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.match(app.elements.get('result-illustration').innerHTML, /blossom\/mirror\.svg/);
});
