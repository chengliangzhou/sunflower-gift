import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const context = vm.createContext({});
vm.runInContext(await readFile(new URL('../dist/gift-state.js', import.meta.url), 'utf8'), context);
vm.runInContext(await readFile(new URL('../dist/gifts.js', import.meta.url), 'utf8'), vm.createContext({window: context}));
const {GiftState, BIRTHDAY_GIFTS: gifts} = context;

test('ten gifts have stable unique IDs and complete content', () => {
  assert.equal(gifts.length, 10);
  assert.equal(new Set(gifts.map(gift => gift.id)).size, gifts.length);
  for (const gift of gifts) {
    for (const key of ['id', 'face', 'name', 'envelope', 'icon', 'category', 'title', 'description', 'note', 'code']) {
      assert.equal(typeof gift[key], 'string', key);
      assert.ok(gift[key].trim().length, key);
    }
  }
});

test('each gift has a distinct local satin face', async () => {
  assert.equal(new Set(gifts.map(gift => gift.face)).size, gifts.length);
  for (const gift of gifts) {
    const svg = await readFile(new URL('../dist/assets/clow/blossom/' + gift.face + '.svg', import.meta.url), 'utf8');
    assert.ok(svg.startsWith('<svg') && svg.includes('filter="url(#satin)"'), gift.face);
  }
});

test('carousel wraps both directions and selects the shortest route', () => {
  assert.equal(GiftState.activeIndex(-1, 5), 4);
  assert.equal(GiftState.activeIndex(-11, 5), 4);
  assert.equal(GiftState.activeIndex(12, 5), 2);
  assert.equal(GiftState.shortestStep(0, 4, 5), -1);
  assert.equal(GiftState.shortestStep(4, 0, 5), 1);
  assert.equal(GiftState.shortestStep(0, 3, 5), -2);
});

test('stored draw follows the gift ID when gift order changes', () => {
  const record = {giftId: gifts[2].id, openedAt: '2026-12-10T12:00:00.000Z'};
  const restored = GiftState.restore(JSON.stringify(record), [...gifts].reverse());
  assert.equal(restored.giftId, record.giftId);
  assert.equal(restored.openedAt, record.openedAt);
});

test('invalid storage cannot break startup or restore a nonexistent gift', () => {
  for (const raw of [null, '', '{broken', 'null', '[]', '{}',
    JSON.stringify({giftId: 'missing', openedAt: '2026-12-10T12:00:00Z'}),
    JSON.stringify({giftId: gifts[0].id, openedAt: 'invalid'})]) {
    assert.equal(GiftState.restore(raw, gifts), null);
  }
});

test('random selection rejects the biased tail and can select every pack', () => {
  let calls = 0;
  const result = GiftState.randomIndex(gifts.length, array => { array[0] = calls++ === 0 ? 0xffffffff : 12; });
  assert.equal(calls, 2);
  assert.equal(result, 2);
  for (let index = 0; index < gifts.length; index++) {
    assert.equal(GiftState.randomIndex(gifts.length, array => { array[0] = index; }), index);
  }
});
