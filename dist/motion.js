(function (scope) {
  'use strict';

  // One bounded loop per interaction; the watchdog also releases controls if rAF stalls.
  function animate(options) {
    const duration = Math.max(1, options.duration);
    const requestFrame = options.requestFrame || scope.requestAnimationFrame.bind(scope);
    const cancelFrame = options.cancelFrame || scope.cancelAnimationFrame.bind(scope);
    const setTimer = options.setTimer || scope.setTimeout.bind(scope);
    const clearTimer = options.clearTimer || scope.clearTimeout.bind(scope);
    const now = options.now || (() => scope.performance.now());
    const interval = 1000 / Math.max(1, Math.min(options.fps || 60, 60));
    const start = now();
    let lastPaint = -Infinity;
    let frameId = null;
    let timerId = null;
    let finished = false;

    function cleanUp() {
      if (frameId !== null) cancelFrame(frameId);
      if (timerId !== null) clearTimer(timerId);
      frameId = timerId = null;
    }

    function finish() {
      if (finished) return;
      finished = true;
      cleanUp();
      try { options.onFrame(1); }
      finally { options.onFinish(); }
    }

    function frame(timestamp) {
      frameId = null;
      if (finished) return;
      const progress = Math.min(Math.max((timestamp - start) / duration, 0), 1);
      if (progress === 1) { finish(); return; }
      if (timestamp - lastPaint >= interval - .5) {
        lastPaint = timestamp;
        try { options.onFrame(progress); }
        catch (error) { finish(); throw error; }
      }
      frameId = requestFrame(frame);
    }

    timerId = setTimer(finish, duration + 250);
    frameId = requestFrame(frame);
    return Object.freeze({finish, cancel() { finished = true; cleanUp(); }});
  }

  scope.FrameMotion = Object.freeze({animate});
})(globalThis);
