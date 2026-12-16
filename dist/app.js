(() => {
  'use strict';

  const gifts = window.BIRTHDAY_GIFTS;
  const state = window.GiftState;
  const $ = id => document.getElementById(id);
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionPreference.matches;
  const query = new URLSearchParams(location.search);
  const preview = query.get('preview') === '1';
  const device = window.navigator || {};
  const lowEffects = query.get('effects') === 'low' || Boolean(device.connection?.saveData)
    || Boolean(device.deviceMemory && device.deviceMemory <= 4)
    || Boolean(device.hardwareConcurrency && device.hardwareConcurrency <= 4);
  document.documentElement?.classList.toggle('low-effects', lowEffects);
  let rotation = null;
  let resizeFrame = null;
  let openingTimer = null;
  let celebrationTimer = null;
  let selectionTimer = null;
  const storageKey = 'sunflower-birthday-gift-v1';
  let position = 0;
  let selectedPosition = 0;
  let busy = false;
  let chosenGift = null;
  let recordSaved = false;
  let suppressClickUntil = 0;

  const icons = {
    sun: '<circle cx="60" cy="53" r="25"/><circle cx="60" cy="53" r="19" stroke-dasharray="1 4"/><path d="M60 16V7m0 83v-8M23 53H14m92 0h-9M34 27l-7-7m66 66-7-7M86 27l7-7M34 79l-7 7M60 80v27m0-8c-15 0-20-8-20-8 12-4 20 8 20 8Zm0-10c14 0 19-9 19-9-12-3-19 9-19 9Z"/><path d="M46 53c5-7 23-7 28 0M48 62c7 6 17 6 24 0"/>',
    moon: '<path d="M77 17a39 39 0 1 0 23 62A36 36 0 0 1 77 17Z"/><path d="m83 34 2 6 7 2-7 2-2 7-2-7-7-2 7-2Zm13 20 1 4 5 1-5 2-1 4-2-4-4-2 4-1Z"/><circle cx="51" cy="74" r="3"/><path d="M29 99h64M41 106h40"/>',
    mountain: '<circle cx="76" cy="30" r="13"/><path d="m12 94 34-57 28 48 15-24 22 33H12Zm22-38 12 8 9-10M77 80l12-19 13 20M9 102h105M35 111h52"/><path d="m20 26 3 5 5 1-5 2-3 5-1-5-5-2 5-1Z"/>',
    flower: '<path d="M60 74v38m0-17c-21 0-26-18-26-18 20 0 26 18 26 18Zm0-6c19 0 25-17 25-17-17 0-25 17-25 17Z"/><ellipse cx="60" cy="30" rx="10" ry="21"/><ellipse cx="60" cy="30" rx="10" ry="21" transform="rotate(60 60 50)"/><ellipse cx="60" cy="30" rx="10" ry="21" transform="rotate(120 60 50)"/><ellipse cx="60" cy="30" rx="10" ry="21" transform="rotate(180 60 50)"/><ellipse cx="60" cy="30" rx="10" ry="21" transform="rotate(240 60 50)"/><ellipse cx="60" cy="30" rx="10" ry="21" transform="rotate(300 60 50)"/><circle cx="60" cy="50" r="13"/>',
    heart: '<path d="M60 87 25 55C4 34 35 9 60 35c25-26 56-1 35 20L60 87Z"/><path d="M60 76 33 51C20 37 40 23 60 46c20-23 40-9 27 5L60 76Z"/><path d="M60 92v17M37 97l-6 7m52-7 6 7M15 70l-6 2m96-2 6 2"/><circle cx="19" cy="19" r="2"/><path d="m100 14 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/>'
  };
  const escapeXml = value => String(value).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[c]));
  const selectedIndex = () => state.activeIndex(selectedPosition, gifts.length);

  const cardImage = id => '<img src="assets/clow/blossom/' + escapeXml(id) + '.svg" alt="" draggable="false">';
  function cardMarkup(gift, reveal = true) {
    const image = id => '<span class="card-surface">' + cardImage(id) + '</span>';
    return '<span class="card-shell"><span class="clow-turn">' +
      image('back') + (reveal ? image(gift.face) : '') + '</span></span>';
  }

  function setFace(index, front) {
    const card = cards[index];
    // Only the revealed card needs a front texture. The other nine share the back.
    if (card.classList.contains('face-up') === front) return;
    card.innerHTML = cardMarkup(gifts[index], front);
    card.classList.toggle('face-up', front);
    card.setAttribute('aria-label', gifts[index].name + (front ? '，已揭晓' : '，点击选牌'));
  }

  gifts.forEach((gift, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card';
    card.setAttribute('aria-label', `${gift.name}，点击选牌`);
    card.innerHTML = cardMarkup(gift, false);
    card.addEventListener('click', () => {
      if (busy || performance.now() < suppressClickUntil) return;
      const step = state.shortestStep(selectedIndex(), index, gifts.length);
      if (step) animateTo(selectedPosition + step, 650);
      else pulseSelection();
    });
    $('carousel').appendChild(card);
  });
  const cards = Array.from($('carousel').children);

  let previousSelection = -1;
  let geometry = measureGeometry();

  function measureGeometry() {
    const diameter = $('carousel').clientWidth || innerWidth;
    return {radius: diameter * .325};
  }

  // Slot zero sits at the centre. The remaining nine share a single circular
  // track, with separate curves into and out of the centre at its bottom.
  function renderCards() {
    const count = cards.length;
    const step = 2 * Math.PI / (count - 1);
    cards.forEach((card, index) => {
      const phase = ((index - position) % count + count) % count;
      const distance = Math.min(phase, count - phase, 1);
      const slot = Math.min(count - 1, Math.max(1, phase));
      const angle = (slot - count / 2) * step;
      const arc = Math.sin(angle) * distance * (1 + 1.65 * (1 - distance));
      const x = geometry.radius * arc;
      const y = -geometry.radius * Math.cos(angle) * distance;
      const scale = 1 - .56 * distance;
      const tilt = Math.sin(2 * angle) * 11 * distance;
      card.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) +
        'px,0) rotate(' + tilt.toFixed(2) + 'deg) scale(' + scale.toFixed(4) + ')';
    });
  }

  function updateSelection() {
    const index = selectedIndex();
    if (index === previousSelection) return;
    const last = previousSelection;
    previousSelection = index;
    cards.forEach((card, cardIndex) => {
      if (last >= 0 && cardIndex !== last && cardIndex !== index) return;
      const active = cardIndex === index;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', String(active));
    });
    const gift = gifts[index];
    $('selection-number').textContent = String(index + 1).padStart(2, '0') + ' / ' + String(gifts.length).padStart(2, '0');
    $('selection-name').textContent = gift.envelope + ' · ' + gift.name;
  }

  function render() { renderCards(); updateSelection(); }

  function setBusy(value) {
    busy = value;
    $('draw-button').disabled = value;
    [$('shuffle-button'), $('previous'), $('next'), ...cards].forEach(button => {
      button.disabled = value;
    });
  }

  function animateTo(nextPosition, duration, done = () => {}) {
    if (busy) return;
    const from = position;
    stopSelectionMagic();
    selectedPosition = nextPosition;
    updateSelection();
    if (reducedMotion || document.hidden) {
      position = selectedPosition = state.activeIndex(nextPosition, gifts.length);
      render();
      done();
      return;
    }
    setBusy(true);
    const stage = $('gift-room').style;
    stage.setProperty('--travel-time', duration + 'ms');
    stage.setProperty('--trail', (nextPosition - from) * 40 + 'deg');
    $('carousel').classList.add('is-moving');
    rotation = window.FrameMotion.animate({
      duration, fps: lowEffects ? 30 : 60,
      onFrame(progress) {
        position = from + (nextPosition - from) * (1 - Math.pow(1 - progress, 3));
        renderCards();
      },
      onFinish() {
        rotation = null;
        position = selectedPosition = state.activeIndex(nextPosition, gifts.length);
        $('carousel').classList.remove('is-moving');
        render();
        setBusy(false);
        pulseSelection();
        done();
      }
    });
  }

  function move(delta) { animateTo(selectedPosition + delta, 650); }
  $('previous').addEventListener('click', () => move(-1));
  $('next').addEventListener('click', () => move(1));
  $('gift-room').addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      move(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  let touchStart = null;
  $('carousel').addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse') touchStart = {x: event.clientX, y: event.clientY};
  });
  $('carousel').addEventListener('pointerup', event => {
    if (!touchStart) return;
    const dx = event.clientX - touchStart.x;
    const dy = event.clientY - touchStart.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      suppressClickUntil = performance.now() + 300;
      move(dx < 0 ? 1 : -1);
    }
    touchStart = null;
  });
  $('carousel').addEventListener('pointercancel', () => { touchStart = null; });
  window.addEventListener('resize', () => {
    if (resizeFrame !== null || document.hidden) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = null;
      geometry = measureGeometry();
      renderCards();
      stopMeteors();
      queueMeteor(true);
    });
  });

  $('shuffle-button').addEventListener('click', () => {
    if (busy || chosenGift) return;
    const target = state.randomIndex(gifts.length, array => crypto.getRandomValues(array));
    const distance = state.activeIndex(target - selectedIndex(), gifts.length);
    $('instruction').textContent = '小葵正在认真挑选，给妈妈的好运派送中…';
    animateTo(selectedPosition + gifts.length + distance, 2150, () => {
      $('instruction').textContent = '小葵选好啦！按「开启生日魔法」翻面';
    });
  });

  function readRecord() {
    if (preview) return null;
    try { return state.restore(localStorage.getItem(storageKey), gifts); }
    catch { return null; }
  }

  function rememberSelection(record, saved) {
    chosenGift = record;
    recordSaved = saved;
    selectedPosition = gifts.findIndex(gift => gift.id === record.giftId);
    position = selectedPosition;
    setFace(selectedPosition, true);
    $('draw-label').textContent = '查看我的生日礼物';
    $('shuffle-button').hidden = true;
    $('experience-link').hidden = false;
    $('instruction').textContent = '卡牌已揭晓，点击下方按钮查看礼物';
    setBusy(false);
    render();
  }

  $('draw-button').addEventListener('click', () => {
    if (busy) return;
    if (chosenGift) { showResult(); return; }
    const existing = readRecord();
    if (existing) { rememberSelection(existing, true); return; }
    chosenGift = {giftId: gifts[selectedIndex()].id, openedAt: new Date().toISOString()};
    recordSaved = false;
    if (!preview) {
      try { localStorage.setItem(storageKey, JSON.stringify(chosenGift)); recordSaved = true; }
      catch { /* The result remains visible and downloadable when storage is unavailable. */ }
    }
    setBusy(true);
    $('draw-label').textContent = '星之魔法正在苏醒…';
    $('gift-room').classList.add('is-opening');
    setFace(selectedIndex(), true);
    startSummon(gifts[selectedIndex()]);
    openingTimer = setTimeout(finishOpening, reducedMotion ? 0 : lowEffects ? 450 : 2000);
  });

  function finishOpening() {
    if (openingTimer === null) return;
    clearTimeout(openingTimer);
    openingTimer = null;
    stopSummon();
    $('gift-room').classList.remove('is-opening');
    rememberSelection(chosenGift, recordSaved);
    if (!document.hidden && !reducedMotion && !lowEffects) celebrate();
  }

  function showResult() {
    const gift = gifts.find(item => item.id === chosenGift?.giftId);
    if (!gift) return;
    $('result-title').textContent = gift.title;
    $('result-category').textContent = gift.category;
    $('result-description').textContent = gift.description;
    $('result-note').textContent = `“${gift.note}”`;
    $('result-code').textContent = gift.code;
    $('result-illustration').innerHTML = cardImage(gift.face);
    $('save-status').textContent = '';
    $('preview-reset').hidden = !preview;
    $('result-experience-link').hidden = preview;
    $('result-hint').textContent = preview ? '这是再次体验，不会改变你已领取的生日礼物。' : recordSaved ? '惊喜已替你记好，再次打开仍会在这里。' : '浏览器未能记住这次礼物，请保存礼物卡留念。';
    if (!$('result-dialog').open) $('result-dialog').showModal();
  }

  $('letter-button').addEventListener('click', () => $('letter-dialog').showModal());
  $('read-letter').addEventListener('click', () => { $('result-dialog').close(); $('letter-dialog').showModal(); });
  $('preview-reset').addEventListener('click', () => {
    if (!preview) return;
    $('result-dialog').close();
    if (chosenGift) setFace(gifts.findIndex(gift => gift.id === chosenGift.giftId), false);
    chosenGift = null;
    recordSaved = false;
    stopCelebration();
    $('draw-label').textContent = '开启生日魔法';
    $('shuffle-button').hidden = false;
    $('experience-link').hidden = true;
    $('instruction').textContent = '点击选牌，按「开启生日魔法」翻面';
    setBusy(false);
  });
  document.querySelectorAll('[data-close]').forEach(button => {
    button.addEventListener('click', () => $(button.dataset.close).close());
  });
  document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  }));

  function wrapText(text, size) {
    const chars = Array.from(text);
    const lines = [];
    for (let index = 0; index < chars.length; index += size) lines.push(chars.slice(index, index + size).join(''));
    return lines;
  }

  $('save-button').addEventListener('click', () => {
    const gift = gifts.find(item => item.id === chosenGift?.giftId);
    if (!gift) return;
    const description = wrapText(gift.description, 22).map((line, index) => `<text x="450" y="${720 + index * 39}" font-size="23" fill="#855b76">${escapeXml(line)}</text>`).join('');
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1250" viewBox="0 0 900 1250"><rect width="900" height="1250" fill="#fff3f7"/><rect x="40" y="40" width="820" height="1170" rx="8" fill="none" stroke="#cf9e57"/><rect x="56" y="56" width="788" height="1138" rx="5" fill="none" stroke="#cf9e57" opacity=".35"/><g fill="#a8587c" text-anchor="middle" font-family="serif"><text x="450" y="135" font-size="22" letter-spacing="7">小葵的生日邮局</text><g transform="translate(290 180) scale(2.66)" fill="none" stroke="#a8587c" stroke-width="1">${icons[gift.icon] || icons.sun}</g><text x="450" y="570" font-size="22">${escapeXml(gift.category)}</text><text x="450" y="648" font-size="38">${escapeXml(gift.title)}</text>${description}<text x="450" y="975" font-size="21">予 · 冉冉小仙女</text><path d="M180 1020h540" stroke="#cf9e57" stroke-dasharray="5 7"/><text x="450" y="1075" font-size="22" letter-spacing="5">${escapeXml(gift.code)}</text><text x="450" y="1140" font-size="18">爸爸 &amp; 周小葵 · 11-26</text></g></svg>`;
    try {
      const url = URL.createObjectURL(new Blob([xml], {type: 'image/svg+xml;charset=utf-8'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = `冉冉的生日礼物-${gift.name}.svg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      $('save-status').textContent = '礼物卡已生成，请在下载中查收。';
    } catch { $('save-status').textContent = '保存暂未成功，可以截图珍藏这份礼物。'; }
  });

  // The public single is streamed only after a user gesture.
  const theme = $('theme');
  const musicButton = $('music-button');
  let musicRequest = 0;
  let musicState = 'paused';
  let musicDeadline = null;
  theme.volume = .3;
  function updateMusic(next) {
    musicState = next;
    const loading = next === 'loading';
    const playing = next === 'playing';
    const failed = next === 'error';
    musicButton.setAttribute('aria-pressed', String(playing));
    musicButton.setAttribute('aria-label', (playing ? '暂停' : loading ? '取消加载' : '播放') + '主题曲 Catch You Catch Me');
    musicButton.classList.toggle('loading', loading);
    $('music-label').textContent = playing ? '暂停音乐' : loading ? '连接中' : failed ? '重新播放' : '播放主题曲';
    $('music-notice').hidden = !failed;
  }

  function stopMusic(next = 'paused') {
    musicRequest++;
    clearTimeout(musicDeadline);
    if (musicState === 'loading' || musicState === 'playing') theme.pause();
    updateMusic(next);
  }

  function musicFailed() {
    if (musicState === 'loading' || musicState === 'playing') stopMusic('error');
  }

  theme.addEventListener('error', musicFailed);
  theme.addEventListener('pause', () => {
    if (theme.paused && musicState === 'playing') stopMusic();
  });
  musicButton.addEventListener('click', async () => {
    if (musicState === 'playing' || musicState === 'loading') { stopMusic(); return; }
    const request = ++musicRequest;
    if (musicState === 'error' || theme.error) theme.load();
    updateMusic('loading');
    musicDeadline = setTimeout(musicFailed, 18000);
    try {
      await theme.play();
      if (request !== musicRequest) return;
      clearTimeout(musicDeadline);
      if (document.hidden || theme.paused) stopMusic();
      else updateMusic('playing');
    } catch {
      if (request === musicRequest) musicFailed();
    }
  });

  function stopSelectionMagic() {
    if (selectionTimer !== null) clearTimeout(selectionTimer);
    selectionTimer = null;
    $('selection-magic').hidden = true;
    $('selection-magic').replaceChildren();
  }

  function pulseSelection() {
    stopSelectionMagic();
    if (reducedMotion || lowEffects || document.hidden) return;
    const rays = Array.from({length: 12}, (_, index) => '<i class="selection-star" style="--angle:' + index * 30 + 'deg;--travel:' + (98 + index % 3 * 20) + 'px"></i>').join('');
    $('selection-magic').innerHTML = '<img class="selection-ring" src="assets/magic-circle.svg" alt=""><span class="selection-flare"></span>' + rays;
    $('selection-magic').hidden = false;
    selectionTimer = setTimeout(stopSelectionMagic, 700);
  }

  function stopSummon() {
    $('summon-scene').hidden = true;
    $('summon-card').replaceChildren();
    $('summon-sparks').replaceChildren();
  }

  function startSummon(gift) {
    stopSelectionMagic();
    stopSummon();
    if (reducedMotion || lowEffects || document.hidden) return;
    // Capture the landing point once, including a scrolled or short viewport.
    const bounds = cards[selectedIndex()].getBoundingClientRect?.();
    const size = Math.min((document.documentElement.clientWidth || innerWidth) * .95, innerHeight * .8, 710);
    if (bounds) {
      const diameter = $('magic-floor').offsetWidth;
      const style = $('summon-scene').style;
      style.setProperty('--origin-x', bounds.left + bounds.width / 2 - document.documentElement.clientWidth / 2 + 'px');
      style.setProperty('--origin-y', bounds.top + bounds.height / 2 - innerHeight / 2 + 'px');
      style.setProperty('--card-height', bounds.height + 'px');
      style.setProperty('--dial', diameter + 'px');
      style.setProperty('--fit', size / diameter);
      style.setProperty('--peak', Math.min(1.55, size * .59 / bounds.height));
    }
    $('summon-card').innerHTML = cardMarkup(gift);
    $('summon-sparks').innerHTML = Array.from({length: 24}, (_, index) => '<i class="summon-spark" style="--angle:' + index * 15 + 'deg;--travel:' + (size * (.41 + index % 4 * .065)) + 'px;--delay:' + index % 6 * 45 + 'ms"></i>').join('');
    $('summon-scene').hidden = false;
  }

  function stopCelebration() {
    if (celebrationTimer !== null) clearTimeout(celebrationTimer);
    celebrationTimer = null;
    $('confetti').hidden = true;
    $('confetti').replaceChildren();
  }

  // A short, bounded burst: no viewport canvas allocation and no JavaScript frame loop.
  function celebrate() {
    stopCelebration();
    const confetti = $('confetti');
    const colors = ['#ed93ac', '#f3be7a', '#ffeba8', '#ffc1c6', '#de905e', '#d5a56c'];
    for (let index = 0; index < 36; index++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece ' + (index % 3 === 0 ? 'petal-piece' : 'star-piece');
      piece.style.setProperty('--dx', (Math.random() - .5) * Math.min(innerWidth * .94, 680) + 'px');
      piece.style.setProperty('--dy', 90 + Math.random() * 150 + 'px');
      piece.style.setProperty('--spin', (Math.random() - .5) * 540 + 'deg');
      piece.style.backgroundColor = colors[index % colors.length];
      confetti.appendChild(piece);
    }
    confetti.hidden = false;
    celebrationTimer = setTimeout(stopCelebration, 1800);
  }

  $('result-dialog').addEventListener('close', stopCelebration);
  // One flight at a time. The browser owns both the travel and the quiet interval.
  const sky = $('meteor-sky');
  let meteorTracks = [];
  function stopMeteors() {
    for (const track of meteorTracks) {
      track.onfinish = null;
      track.cancel();
    }
    meteorTracks = [];
  }

  function queueMeteor(first = false) {
    if (meteorTracks.length || document.hidden || reducedMotion || lowEffects || !sky.animate) return;
    if (!sky.children.length) {
      sky.appendChild(document.createElement('span'));
      for (let i = 0; i < 5; i++) sky.appendChild(document.createElement('i'));
    }
    const [head, ...dust] = sky.children;
    const width = sky.clientWidth;
    const height = sky.clientHeight;
    const range = (min, max) => min + Math.random() * (max - min);
    const delay = first ? range(650, 1350) : range(4000, 9000);
    const duration = range(950, 1450);
    // The greeting occupies the centre. Narrow skies get shorter, steeper paths.
    const lane = Math.max(width * .16, width / 2 - 220);
    const run = Math.min(lane * range(.7, .9), 370);
    const fall = Math.min(Math.max(115, run) * range(.31, .58), height * .51);
    const margin = range(width * .012, lane - run);
    const x = Math.random() < .5 ? run + margin : width - margin;
    const y = range(height * .08, height * .84 - fall);
    const angle = Math.atan2(-fall, run);
    const at = t => 'translate3d(' + (x - run * t) + 'px,' + (y + fall * t) + 'px,0)';
    const trail = (t, scale) => at(t) + ' rotate(' + angle + 'rad) scaleX(' + scale + ')';
    head.style.width = Math.min(Math.hypot(run, fall) * range(.46, .75), 176) + 'px';
    const flight = head.animate([
      {transform: trail(0, .12), opacity: 0},
      {transform: trail(.23, .77), opacity: .93, offset: .23},
      {transform: trail(.62, 1), opacity: .96, offset: .62},
      {transform: trail(1, .33), opacity: 0}
    ], {delay, duration});
    meteorTracks.push(flight);

    // Each ember separates at the head's current position and fades behind it.
    dust.forEach((spark, index) => {
      const t = .19 + index * .1 + range(0, .07);
      const origin = at(t);
      const drift = ' translate(' + range(-10, -3) + 'px,' + range(-4, 8) + 'px)';
      meteorTracks.push(spark.animate([
        {transform: origin + ' scale(.35)', opacity: 0},
        {transform: origin, opacity: range(.6, 1), offset: .18},
        {transform: origin + drift + ' scale(.2)', opacity: 0}
      ], {delay: delay + duration * t, duration: duration * range(.21, .32)}));
    });
    flight.onfinish = () => {
      meteorTracks = [];
      queueMeteor();
    };
  }

  function pauseEffects() {
    stopMeteors();
    $('companions').classList.add('paused');
    rotation?.finish();
    stopSelectionMagic();
    stopSummon();
    if (resizeFrame !== null) { cancelAnimationFrame(resizeFrame); resizeFrame = null; }
    finishOpening();
    stopCelebration();
    if (musicState === 'loading' || musicState === 'playing') stopMusic();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseEffects();
    else {
      geometry = measureGeometry();
      renderCards();
      $('companions').classList.remove('paused');
      queueMeteor();
    }
  });
  window.addEventListener('pagehide', pauseEffects);
  window.addEventListener('pageshow', () => {
    $('companions').classList.toggle('paused', document.hidden);
    queueMeteor(true);
  });
  motionPreference.addEventListener?.('change', event => {
    reducedMotion = event.matches;
    if (!reducedMotion) queueMeteor(true);
    else {
      stopMeteors();
      rotation?.finish();
      stopSelectionMagic();
      stopSummon();
      finishOpening();
      stopCelebration();
    }
  });

  $('experience-link').hidden = true;
  const saved = readRecord();
  if (saved) rememberSelection(saved, true);
  else render();
  queueMeteor(true);
})();
