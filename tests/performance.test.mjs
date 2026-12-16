import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createApp} from './helpers/app-harness.mjs';

test('idle page keeps the static star field free of JS timers and animation frames', () => {
  const app = createApp({reduced: false});
  app.resetMetrics();
  app.advance(10000);
  assert.equal(app.pendingFrames, 0);
  assert.equal(app.pendingTimers, 0);
  assert.equal(app.elements.get('stars').children.length, 0);
  assert.equal(app.metrics.styleWrites, 0);
  assert.equal(app.metrics.textWrites, 0);
});

function meteorPreview(options = {}) {
  const tracks = [];
  const app = createApp({
    reduced: false, ...options,
    animate(frames, timing) {
      const track = {frames, ...timing, cancelled: false, cancel() { this.cancelled = true; }};
      tracks.push(track);
      return track;
    }
  });
  return {app, tracks, sky: app.elements.get('meteor-sky')};
}

test('one meteor reuses five embers with a quiet interval and no JS animation loop', () => {
  const {app, tracks, sky} = meteorPreview();
  assert.equal(tracks.length, 6);
  const nodes = [...sky.children];
  assert.equal(nodes.length, 6);
  const first = tracks[0];
  assert.ok(first.delay >= 650 && first.delay <= 1350);
  assert.ok(first.duration >= 950 && first.duration <= 1450);
  for (const spark of tracks.slice(1)) {
    assert.ok(spark.delay > first.delay);
    assert.ok(spark.delay + spark.duration <= first.delay + first.duration);
  }
  first.onfinish();
  assert.equal(tracks.length, 12);
  assert.ok(tracks[6].delay >= 4000 && tracks[6].delay <= 9000);
  assert.deepEqual(sky.children, nodes);
  assert.equal(app.pendingFrames, 0);
  assert.equal(app.pendingTimers, 0);
});

test('meteor paths stay to one side of the greeting and fit the sky after resizing', () => {
  const {app, tracks, sky} = meteorPreview();
  for (const [width, height] of [[1150, 238], [390, 165], [320, 165], [1920, 260]]) {
    sky.clientWidth = width;
    sky.clientHeight = height;
    const before = tracks.length;
    app.resize();
    app.frame();
    assert.ok(tracks[before - 6].cancelled);
    assert.equal(tracks.length, before + 6);
    const frames = tracks[before].frames;
    const positions = frames.map(({transform}) => {
      const [, x, y] = transform.match(/translate3d\(([\d.]+)px,([\d.]+)px/);
      return [Number(x), Number(y)];
    });
    const left = positions[0][0] < width / 2;
    for (const [x, y] of positions) {
      assert.ok(y > 0 && y < height);
      assert.ok(x > 0 && x < width);
      assert.ok(left ? x < width * .4 : x > width * .6);
    }
    assert.ok(positions[0][1] < positions.at(-1)[1]);
  }
});

test('meteors stop offscreen and respect motion preferences without duplicate flights', () => {
  for (const options of [{reduced: true}, {effects: 'low'}, {memory: 4}]) {
    assert.equal(meteorPreview(options).sky.children.length, 0);
  }
  const {app, tracks} = meteorPreview();
  app.hide();
  assert.ok(tracks.every(track => track.cancelled && !track.onfinish));
  app.hide(false);
  app.pageshow();
  assert.equal(tracks.length, 12);
  app.reduceMotion();
  assert.ok(tracks.every(track => track.cancelled));
  app.reduceMotion(false);
  assert.equal(tracks.length, 18);
  app.pagehide();
  assert.ok(tracks.every(track => track.cancelled));
  app.pageshow();
  assert.equal(tracks.length, 24);
});

test('144 Hz callbacks do not rewrite labels per frame and painting is capped', context => {
  const app = createApp({reduced: false});
  app.resetMetrics();
  app.click('next');
  for (let index = 0; index < 120; index++) app.frame(1000 / 144);
  assert.equal(app.elements.get('next').disabled, false);
  assert.equal(app.pendingFrames, 0);
  app.advance(700); // Let the bounded selection seal finish.
  assert.equal(app.pendingTimers, 0);
  assert.equal(app.metrics.textWrites, 2);
  assert.equal(app.metrics.attributeWrites, 2);
  assert.ok(app.metrics.transforms <= app.gifts.length * 42, 'no more than 60 paints/second plus final settling');
  context.diagnostic('Simulated 144 Hz interaction: ' + JSON.stringify(app.metrics));
});

test('stalled rAF cannot permanently lock the controls', () => {
  const app = createApp({reduced: false});
  app.click('next');
  assert.equal(app.elements.get('next').disabled, true);
  app.advance(1000);
  app.advance(700); // The watchdog also triggers the final selection pulse.
  assert.equal(app.elements.get('next').disabled, false);
  assert.equal(app.pendingFrames, 0);
  assert.equal(app.pendingTimers, 0);
  assert.match(app.elements.get('selection-number').textContent, /02/);
  app.click('previous');
  app.advance(1000);
  assert.match(app.elements.get('selection-number').textContent, /01/);
});

test('backgrounding during shuffle settles once and cancels the loop', () => {
  const app = createApp({reduced: false});
  app.click('shuffle-button');
  app.frame();
  app.hide();
  assert.equal(app.pendingFrames, 0);
  assert.equal(app.pendingTimers, 0);
  assert.equal(app.elements.get('next').disabled, false);
  app.hide(false);
  assert.equal(app.pendingFrames, 0);
  app.click('next');
  app.flush();
  assert.equal(app.elements.get('next').disabled, false);
});

test('resize events are coalesced into one frame', () => {
  const app = createApp({reduced: false});
  app.resetMetrics();
  for (let index = 0; index < 100; index++) app.resize();
  assert.equal(app.pendingFrames, 1);
  app.frame();
  assert.equal(app.pendingFrames, 0);
  assert.equal(app.metrics.transforms, app.gifts.length);
  assert.equal(app.metrics.textWrites, 0);
});

test('opening in the background keeps the gift and waits for a click after returning', () => {
  const app = createApp({reduced: false});
  app.click('draw-button');
  app.hide();
  assert.equal(app.elements.get('result-dialog').open, false);
  assert.equal(app.elements.get('draw-button').disabled, false);
  assert.equal(app.pendingTimers, 0);
  app.hide(false);
  assert.equal(app.elements.get('result-dialog').open, false);
  app.click('draw-button');
  assert.equal(app.elements.get('result-dialog').open, true);
  assert.equal(app.elements.get('result-title').textContent, app.gifts[0].title);
});

test('celebration is bounded and closing the dialog immediately releases it', () => {
  const app = createApp({reduced: false});
  app.click('draw-button');
  app.advance(2000);
  assert.equal(app.elements.get('confetti').children.length, 36);
  assert.equal(app.pendingFrames, 0);
  app.click('draw-button');
  app.elements.get('result-dialog').close();
  assert.equal(app.elements.get('confetti').hidden, true);
  assert.equal(app.elements.get('confetti').children.length, 0);
  assert.equal(app.pendingTimers, 0);
});

test('low effects mode skips particles and reducing motion finishes a running interaction', () => {
  const app = createApp({reduced: false, effects: 'low'});
  app.click('next');
  app.frame();
  app.reduceMotion();
  assert.equal(app.pendingFrames, 0);
  assert.equal(app.elements.get('next').disabled, false);
  app.click('draw-button');
  app.flush();
  assert.equal(app.elements.get('confetti').children.length, 0);
});

test('pagehide cancels rotation and removes temporary compositor hints', () => {
  const app = createApp({reduced: false});
  app.click('next');
  app.pagehide();
  assert.equal(app.pendingFrames, 0);
  assert.equal(app.pendingTimers, 0);
  assert.equal(app.elements.get('carousel').classList.contains('is-moving'), false);
});

test('style effects have no procedural noise or blur filters', async () => {
  const css = await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /feTurbulence|backdrop-filter|filter\s*:/);
  for (const file of ['magic-circle.svg', 'sun-moon.svg', 'stardust.svg']) {
    const texture = await readFile(new URL('../dist/assets/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(texture, /<filter|feTurbulence/, file);
  }
});
