import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createApp} from './helpers/app-harness.mjs';

const storageKey = 'sunflower-birthday-gift-v1';

test('drawing selects the front pack once and restores it after reload', () => {
  const app = createApp();
  app.click('next');
  app.click('next');
  app.click('draw-button');
  app.click('draw-button');
  app.flush();
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-dialog').open, true);
  assert.equal(app.elements.get('result-title').textContent, app.gifts[2].title);
  assert.equal(JSON.parse(app.saved.get(storageKey)).giftId, app.gifts[2].id);
  assert.equal(app.elements.get('next').disabled, false);
  const reloaded = createApp({saved: app.saved});
  assert.equal(reloaded.elements.get('draw-label').textContent, '查看我的生日礼物');
  reloaded.click('draw-button');
  assert.equal(reloaded.elements.get('result-title').textContent, app.gifts[2].title);
});

test('storage failures still reveal a gift and keep the save warning on reopening', () => {
  const app = createApp({blockedStorage: true});
  app.click('draw-button');
  app.flush();
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.match(app.elements.get('result-hint').textContent, /未能记住/);
  app.elements.get('result-dialog').close();
  app.click('draw-button');
  assert.match(app.elements.get('result-hint').textContent, /未能记住/);
});

test('preview can redraw without replacing the formal saved gift', () => {
  const record = JSON.stringify({giftId: 'journey', openedAt: '2026-12-10T12:00:00Z'});
  const saved = new Map([[storageKey, record]]);
  const app = createApp({saved, preview: true});
  app.click('draw-button');
  app.flush();
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-title').textContent, app.gifts[0].title);
  assert.equal(app.elements.get('preview-reset').hidden, false);
  app.click('preview-reset');
  app.click('next');
  app.click('draw-button');
  app.flush();
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-title').textContent, app.gifts[1].title);
  assert.equal(saved.get(storageKey), record);
});

test('a saved gift does not disable browsing and viewing it preserves the front pack', () => {
  const record = JSON.stringify({giftId: 'journey', openedAt: '2026-12-10T12:00:00Z'});
  const saved = new Map([[storageKey, record]]);
  const app = createApp({saved});
  assert.equal(app.elements.get('previous').disabled, false);
  assert.equal(app.elements.get('next').disabled, false);
  assert.ok(app.elements.get('carousel').children.every(card => !card.disabled));
  app.click('next');
  assert.match(app.elements.get('selection-number').textContent, /04/);
  const selection = app.elements.get('selection-name').textContent;
  app.click('draw-button');
  assert.equal(app.elements.get('result-title').textContent, app.gifts[2].title);
  assert.equal(app.elements.get('selection-name').textContent, selection);
  assert.equal(saved.get(storageKey), record);
  app.elements.get('result-dialog').close();
  app.elements.get('carousel').children[0].click();
  assert.match(app.elements.get('selection-number').textContent, /01/);
  app.click('draw-button');
  assert.equal(app.elements.get('result-title').textContent, app.gifts[2].title);
  assert.equal(saved.get(storageKey), record);
});

test('normal motion also settles and unlocks navigation after restoring a gift', () => {
  const record = JSON.stringify({giftId: 'journey', openedAt: '2026-12-10T12:00:00Z'});
  const saved = new Map([[storageKey, record]]);
  const app = createApp({saved, reduced: false});
  app.click('next');
  assert.equal(app.elements.get('next').disabled, true);
  for (let frame = 0; frame < 60; frame++) app.frame();
  assert.equal(app.elements.get('next').disabled, false);
  assert.equal(app.pendingFrames, 0);
  assert.match(app.elements.get('selection-number').textContent, /04/);
  app.click('draw-button');
  assert.equal(app.elements.get('result-title').textContent, app.gifts[2].title);
  assert.equal(saved.get(storageKey), record);
});

test('saved result exposes a repeat-experience entry on the page and in the dialog', () => {
  const record = JSON.stringify({giftId: 'journey', openedAt: '2026-12-10T12:00:00Z'});
  const saved = new Map([[storageKey, record]]);
  const app = createApp({saved});
  assert.equal(app.elements.get('experience-link').hidden, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-experience-link').hidden, false);
  assert.equal(app.elements.get('preview-reset').hidden, true);
  assert.equal(saved.get(storageKey), record);
});

test('fresh experience offers a new draw and reset returns to the initial state', () => {
  const app = createApp({preview: true});
  assert.equal(app.elements.get('experience-link').hidden, true);
  app.click('draw-button');
  app.flush();
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-dialog').open, true);
  assert.equal(app.elements.get('experience-link').hidden, false);
  assert.equal(app.elements.get('result-experience-link').hidden, true);
  app.click('preview-reset');
  assert.equal(app.elements.get('experience-link').hidden, true);
  assert.equal(app.elements.get('shuffle-button').hidden, false);
  assert.equal(app.elements.get('draw-button').disabled, false);
  assert.equal(app.saved.has(storageKey), false);
});

test('only the draw button flips the selected card and preview resets every card', () => {
  const app = createApp({preview:true});
  const cards = app.elements.get('carousel').children;
  const up = card => card.classList.contains('face-up');
  assert.ok(cards.every(card => !up(card) && card.innerHTML.includes('blossom/back.svg')));
  cards[0].click();
  assert.ok(!up(cards[0]));
  cards[0].click();
  assert.ok(!up(cards[0]));
  cards[2].click();
  assert.ok(cards.every(card => !up(card)));
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  app.flush();
  assert.deepEqual(cards.filter(up), [cards[2]]);
  cards[1].click();
  assert.deepEqual(cards.filter(up), [cards[2]]);
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-title').textContent, app.gifts[2].title);
  app.click('preview-reset');
  assert.ok(cards.every(card => !up(card)));
  assert.ok(cards.every(card => (card.innerHTML.match(/<img /g) || []).length === 1));
});

test('ten backs rotate through both ends and only the drawn face loads and persists', () => {
  const app = createApp();
  const cards = app.elements.get('carousel').children;
  const number = () => app.elements.get('selection-number').textContent;
  assert.equal(cards.length, 10);
  assert.equal(number(), '01 / 10');
  app.click('previous');
  assert.equal(number(), '10 / 10');
  app.click('next');
  assert.equal(number(), '01 / 10');
  for (const [i, card] of cards.entries()) {
    card.click();
    assert.ok(card.classList.contains('is-active'));
    assert.ok(!card.classList.contains('face-up'));
    assert.equal(number(), String(i + 1).padStart(2, '0') + ' / 10');
    assert.equal((card.innerHTML.match(/<img /g) || []).length, 1);
  }
  app.click('draw-button');
  app.flush();
  assert.ok(cards[9].innerHTML.includes('blossom/mirror.svg'));
  assert.equal(app.elements.get('result-dialog').open, false);
  const restored = createApp({saved: app.saved});
  assert.equal(restored.elements.get('selection-number').textContent, '10 / 10');
  assert.ok(restored.elements.get('carousel').children[9].classList.contains('face-up'));
  restored.click('draw-button');
  assert.equal(restored.elements.get('result-title').textContent, app.gifts[9].title);
});

function cardPose(card) {
  const match = card.style.transform.match(/^translate3d\(([-.\d]+)px,([-.\d]+)px,0\) rotate\(([-.\d]+)deg\) scale\(([\d.]+)\)$/);
  assert.ok(match, 'card follows a planar translate/rotate/scale transform');
  const [x, y, degrees, scale] = match.slice(1).map(Number);
  return {x, y, degrees, scale};
}

test('one large card is centred and nine sit at equal angles on a true circle', async () => {
  const css = await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('--height: calc(var(--dial) * .37)'));
  assert.ok(css.includes('width: calc(var(--height) * .45)'));
  const app = createApp();
  const stage = app.elements.get('carousel');
  for (const diameter of [260, 320, 375, 469, 540]) {
    stage.clientWidth = diameter;
    app.resize();
    app.frame();
    for (const target of stage.children) {
      target.click();
      assert.deepEqual(cardPose(target), {x: 0, y: 0, degrees: 0, scale: 1});
      assert.ok(target.classList.contains('is-active'));
      const angles = [];
      for (const other of stage.children.filter(card => card !== target)) {
        const {x, y, degrees, scale} = cardPose(other);
        assert.equal(scale, .44);
        assert.ok(Math.abs(Math.hypot(x, y) - diameter * .325) < .02);
        const angle = degrees * Math.PI / 180;
        const halfHeight = diameter * .37 * scale / 2 + 3 * scale;
        const halfWidth = diameter * .37 * .45 * scale / 2 + 3 * scale;
        for (const dx of [halfWidth, -halfWidth]) {
          for (const dy of [halfHeight, -halfHeight]) {
            const px = x + dx * Math.cos(angle) - dy * Math.sin(angle);
            const py = y + dx * Math.sin(angle) + dy * Math.cos(angle);
            assert.ok(Math.hypot(px, py) < diameter * .425, 'card stays inside the compass ring');
          }
        }
        angles.push(Math.atan2(y, x));
      }
      assert.equal(angles.length, 9);
      angles.sort((a, b) => a - b);
      for (let i = 1; i < angles.length; i++) {
        assert.ok(Math.abs(angles[i] - angles[i - 1] - Math.PI * 2 / 9) < .001);
      }
    }
  }
});

test('card centres stay separated as the two bottom slots exchange with the centre', () => {
  const app = createApp({reduced: false});
  const stage = app.elements.get('carousel');
  stage.clientWidth = 340;
  app.resize();
  app.frame();
  for (const action of ['next', 'previous', 'shuffle-button']) {
    app.click(action);
    for (let frame = 0; frame < 145; frame++) {
      app.frame();
      const poses = stage.children.map(cardPose);
      for (const [i, a] of poses.entries()) {
        for (const b of poses.slice(i + 1)) {
          assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 40);
        }
      }
    }
    assert.equal(app.elements.get('next').disabled, false);
  }
});
