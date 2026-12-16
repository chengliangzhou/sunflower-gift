(function (scope) {
  'use strict';

  function activeIndex(position, count) {
    return ((position % count) + count) % count;
  }

  function shortestStep(from, to, count) {
    const forward = activeIndex(to - from, count);
    return forward > count / 2 ? forward - count : forward;
  }

  // Rejection sampling keeps all packs equally likely without modulo bias.
  function randomIndex(count, fillRandom) {
    if (!Number.isInteger(count) || count < 1 || count > 0x100000000) {
      throw new RangeError('Card count must be a positive 32-bit integer.');
    }
    const value = new Uint32Array(1);
    const bound = Math.floor(0x100000000 / count) * count;
    do { fillRandom(value); } while (value[0] >= bound);
    return value[0] % count;
  }

  function restore(raw, gifts) {
    try {
      const record = JSON.parse(raw);
      if (!record || typeof record.giftId !== 'string' || typeof record.openedAt !== 'string') return null;
      if (!Number.isFinite(Date.parse(record.openedAt))) return null;
      if (!gifts.some(gift => gift.id === record.giftId)) return null;
      return {giftId: record.giftId, openedAt: record.openedAt};
    } catch { return null; }
  }

  scope.GiftState = Object.freeze({activeIndex, shortestStep, randomIndex, restore});
})(globalThis);
