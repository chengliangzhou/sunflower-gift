import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from './helpers/app-harness.mjs';

function finishTurn(app) { for (let frame = 0; frame < 45; frame++) app.frame(); }

test('selection seal is bounded and leaves the idle page with no animation work', () => {
  const app = createApp({reduced: false});
  assert.equal(app.elements.get('selection-magic').hidden, true);
  app.click('next');
  finishTurn(app);
  const seal = app.elements.get('selection-magic');
  assert.equal(seal.hidden, false);
  assert.equal((seal.innerHTML.match(/class="selection-star"/g) || []).length, 12);
  assert.equal(app.pendingFrames, 0);
  app.advance(700);
  assert.equal(seal.hidden, true);
  assert.equal(seal.innerHTML, '');
  assert.equal(app.pendingTimers, 0);
});

test('repeated selections replace rather than accumulate magic effects', () => {
  const app = createApp({reduced: false});
  for (let turn = 0; turn < 8; turn++) {
    app.click('next');
    finishTurn(app);
    assert.ok(app.pendingTimers <= 1);
    assert.equal((app.elements.get('selection-magic').innerHTML.match(/class="selection-star"/g) || []).length, 12);
  }
  app.advance(700);
  assert.equal(app.pendingFrames, 0);
  assert.equal(app.pendingTimers, 0);
});

test('summoning completes in two seconds, cleans its layers and reveals the selected gift', () => {
  const app = createApp({reduced: false});
  app.click('draw-button');
  assert.equal(app.elements.get('summon-scene').hidden, false);
  assert.match(app.elements.get('summon-card').innerHTML, /clow\/blossom\/light\.svg/);
  assert.equal((app.elements.get('summon-sparks').innerHTML.match(/class="summon-spark"/g) || []).length, 24);
  assert.equal(app.pendingFrames, 0);
  app.advance(1999);
  assert.equal(app.elements.get('result-dialog').open, false);
  app.advance(1);
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-dialog').open, true);
  assert.equal(app.elements.get('summon-scene').hidden, true);
  assert.equal(app.elements.get('summon-card').innerHTML, '');
  assert.equal(app.elements.get('summon-sparks').innerHTML, '');
  assert.equal(app.elements.get('result-title').textContent, app.gifts[0].title);
  assert.equal(app.elements.get('confetti').children.length, 36);
  app.advance(1800);
  assert.equal(app.elements.get('confetti').children.length, 0);
  assert.equal(app.pendingTimers, 0);
});

test('backgrounding the summon clears effects and waits for manual viewing on return', () => {
  const app = createApp({reduced: false});
  app.click('draw-button');
  app.hide();
  assert.equal(app.elements.get('summon-scene').hidden, true);
  assert.equal(app.elements.get('selection-magic').hidden, true);
  assert.equal(app.pendingTimers, 0);
  assert.equal(app.pendingFrames, 0);
  assert.equal(app.elements.get('result-dialog').open, false);
  app.hide(false);
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-dialog').open, true);
  assert.equal(app.elements.get('confetti').children.length, 0);
});

test('low effects keeps a short reveal and skips the full-screen summon', () => {
  const app = createApp({reduced: false, effects: 'low'});
  app.click('draw-button');
  assert.equal(app.elements.get('summon-scene').hidden, true);
  app.advance(450);
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-dialog').open, true);
  assert.equal(app.elements.get('confetti').children.length, 0);
  assert.equal(app.pendingTimers, 0);
});

test('enabling reduced motion finishes a running summon immediately', () => {
  const app = createApp({reduced: false});
  app.click('draw-button');
  app.reduceMotion();
  assert.equal(app.elements.get('summon-scene').hidden, true);
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-dialog').open, true);
  assert.equal(app.elements.get('draw-button').disabled, false);
  assert.equal(app.pendingTimers, 0);
  assert.equal(app.pendingFrames, 0);
});

test('the three companions use local two-by-two illustrated pose sheets', async () => {
  const asset = path => readFile(new URL('../dist/' + path, import.meta.url));
  const html = (await asset('index.html')).toString();
  const css = (await asset('companions.css')).toString();
  for (const role of ['sakura', 'tomoyo', 'kero']) assert.ok(html.includes(role + '"'));
  for (const sheet of ['sakura-tomoyo.png', 'kero-flight.png']) {
    assert.ok(css.includes(sheet));
    const png = await asset('assets/' + sheet);
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16), png.readUInt32BE(20));
    assert.equal(png.readUInt32BE(16) % 2, 0);
    assert.equal(png[25], 6, 'RGBA sprites retain transparency');
  }
  assert.match(css, /prefers-reduced-motion: no-preference/);
  assert.match(css, /steps\(1,\s*end\)/);
  assert.match(css, /background-size: 200% 200%/);
  assert.match(css, /pointer-events: none/);
});

test('character motion pauses offscreen and resumes on back-forward cache restore', () => {
  const app = createApp({reduced: false});
  const paused = () => app.elements.get('companions').classList.contains('paused');
  assert.equal(paused(), false);
  app.hide();
  assert.equal(paused(), true);
  app.pageshow();
  assert.equal(paused(), true);
  app.hide(false);
  assert.equal(paused(), false);
  app.pagehide();
  assert.equal(paused(), true);
  app.pageshow();
  assert.equal(paused(), false);
  assert.equal(app.pendingFrames + app.pendingTimers, 0);
});
