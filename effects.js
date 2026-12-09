/*!
 * effects.js - Gingerbread Village atmosphere and interaction
 * Canvas snowfall, house lights, warm sparkle bursts and time-of-day switching.
 * Self-contained, dependency-free and idempotent. It follows .workstream/CONTRACT.md.
 */
(function () {
  'use strict';

  if (window.__gingerbreadEffects) return;
  window.__gingerbreadEffects = true;

  var TAU = Math.PI * 2;
  var MODES = ['day', 'twilight', 'night'];
  var SNOW_ORDER = ['light', 'medium', 'heavy'];
  var SNOW_INTENSITIES = {
    light: { label: 'Light', factor: 0.55 },
    medium: { label: 'Medium', factor: 1 },
    heavy: { label: 'Heavy', factor: 1.7 }
  };
  var DEFAULT_SNOW = 'medium';
  var SPARKLE_COLORS = ['#fff3cf', '#ffe6a3', '#ffd166', '#ffc247', '#ffb347', '#ff9f43', '#ffe9b0'];

  var started = false;
  var timeButtons = [];

  var snow = {
    canvas: null,
    ctx: null,
    flakes: [],
    w: 0,
    h: 0,
    dpr: 1,
    raf: 0,
    running: false,
    lastT: 0,
    gust: 0,
    gustTarget: 0,
    gustTimer: 2.4,
    reduced: false,
    intensity: DEFAULT_SNOW,
    intensityFactor: 1,
    button: null
  };

  var sparkle = {
    layer: null,
    active: [],
    max: 180,
    reduced: false
  };

  // ---------------------------------------------------------------- utilities

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function prefersReducedMotion() {
    try {
      return Boolean(
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (error) {
      return false;
    }
  }

  function watchReducedMotion(handler) {
    if (!window.matchMedia) return;
    var query;
    try {
      query = window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch (error) {
      return;
    }
    var onChange = function () {
      handler(query.matches);
    };
    if (typeof query.addEventListener === 'function') query.addEventListener('change', onChange);
    else if (typeof query.addListener === 'function') query.addListener(onChange);
  }

  function readMode(button) {
    if (!button) return null;
    if (button.dataset && button.dataset.mode) return button.dataset.mode;
    return button.getAttribute('data-mode');
  }

  // ---------------------------------------------------------------- portrait

  function init() {
    if (started) return;
    started = true;

    snow.reduced = prefersReducedMotion();
    sparkle.reduced = snow.reduced;

    watchReducedMotion(function (reduced) {
      snow.reduced = reduced;
      sparkle.reduced = reduced;
      if (snow.canvas) resizeSnowfall();
    });

    ensureSparkleLayer();
    initSnowfall();
    initHouses();
    initTimeSwitcher();
    initSnowControl();
    initKeyboardShortcuts();
  }

  // ----------------------------------------------------------------- snowfall

  function initSnowfall() {
    var canvas = document.getElementById('snow-canvas');
    if (!canvas) return;

    var ctx = null;
    try {
      ctx = canvas.getContext('2d', { alpha: true });
    } catch (error) {
      ctx = null;
    }
    if (!ctx) return;

    snow.canvas = canvas;
    snow.ctx = ctx;
    sizeSnowfall();

    var resizePending = false;
    var scheduleResize = function () {
      if (resizePending) return;
      resizePending = true;
      window.requestAnimationFrame(function () {
        resizePending = false;
        resizeSnowfall();
      });
    };

    window.addEventListener('resize', scheduleResize, { passive: true });
    window.addEventListener('orientationchange', scheduleResize);
    if (window.visualViewport && window.visualViewport.addEventListener) {
      window.visualViewport.addEventListener('resize', scheduleResize);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopSnowfall();
      else startSnowfall();
    });
    window.addEventListener('pagehide', stopSnowfall);

    if (!document.hidden) startSnowfall();
  }

  function sizeSnowfall() {
    if (!snow.canvas || !snow.ctx) return;

    var previousWidth = snow.w;
    var previousHeight = snow.h;

    var rect = null;
    try {
      rect = snow.canvas.getBoundingClientRect();
    } catch (error) {
      rect = null;
    }

    var width = rect && rect.width > 2 ? rect.width : window.innerWidth || 320;
    var height = rect && rect.height > 2 ? rect.height : window.innerHeight || 240;
    if (!(width > 0) || !(height > 0)) return;

    var dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    var backingWidth = Math.max(1, Math.round(width * dpr));
    var backingHeight = Math.max(1, Math.round(height * dpr));

    if (snow.canvas.width !== backingWidth) snow.canvas.width = backingWidth;
    if (snow.canvas.height !== backingHeight) snow.canvas.height = backingHeight;
    // CSS pixel coordinates from here on; the transform survives resets below.
    snow.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    snow.w = width;
    snow.h = height;
    snow.dpr = dpr;

    if (previousWidth > 1 && previousHeight > 1) {
      var scaleX = width / previousWidth;
      var scaleY = height / previousHeight;
      for (var i = 0; i < snow.flakes.length; i += 1) {
        snow.flakes[i].x *= scaleX;
        snow.flakes[i].y *= scaleY;
      }
    }

    syncFlakes();
  }

  function resizeSnowfall() {
    sizeSnowfall();
    if (!document.hidden) startSnowfall();
  }

  function snowTargetCount() {
    var area = Math.max(0, snow.w * snow.h);
    var count = Math.round(area / 7000);
    count = clamp(count || 120, 120, 220);
    count = Math.max(1, Math.round(count * (snow.intensityFactor || 1)));
    if (snow.reduced) count = Math.max(48, Math.round(count * 0.4));
    return count;
  }

  function syncFlakes() {
    var target = snowTargetCount();
    var flakes = snow.flakes;
    while (flakes.length < target) flakes.push(createFlake());
    if (flakes.length > target) flakes.length = target;
    if (snow.canvas) {
      if (snow.canvas.dataset) snow.canvas.dataset.flakes = String(flakes.length);
      else snow.canvas.setAttribute('data-flakes', String(flakes.length));
    }
  }

  function createFlake() {
    var depth = 0.35 + Math.random() * 0.65;
    return {
      x: Math.random() * Math.max(1, snow.w),
      y: Math.random() * Math.max(1, snow.h),
      r: 0.75 + depth * 1.5,
      depth: depth,
      vy: 12 + depth * 30 + Math.random() * 8,
      alpha: 0.5 + Math.random() * 0.45,
      sway: 5 + Math.random() * 16,
      freq: 0.35 + Math.random() * 0.85,
      phase: Math.random() * TAU,
      tw: 0.5 + Math.random() * 1.7,
      twPhase: Math.random() * TAU
    };
  }

  function updateSnow(dt, time) {
    snow.gustTimer -= dt;
    if (snow.gustTimer <= 0) {
      snow.gustTarget = (Math.random() * 2 - 1) * (0.55 + Math.random() * 0.75);
      snow.gustTimer = 3.5 + Math.random() * 6.5;
    }
    snow.gustTarget *= Math.exp(-dt * 0.9);
    snow.gust += (snow.gustTarget - snow.gust) * Math.min(1, dt * 3);

    var baseWind = 8 + Math.sin(time * 0.08) * 5;
    var gustWind = snow.gust * 40;
    var scale = snow.reduced ? 0.5 : 1;
    var pad = 40;
    var spanX = snow.w + pad * 2;

    for (var i = 0; i < snow.flakes.length; i += 1) {
      var flake = snow.flakes[i];
      var swayVelocity = Math.sin(time * flake.freq + flake.phase) * flake.sway * scale;
      flake.x += (swayVelocity + (baseWind + gustWind) * flake.depth) * scale * dt;
      flake.y += flake.vy * scale * dt;

      if (flake.x < -pad) flake.x += spanX;
      else if (flake.x > snow.w + pad) flake.x -= spanX;

      if (flake.y - flake.r > snow.h + 20) {
        flake.y = -flake.r - Math.random() * 30;
        flake.x = Math.random() * snow.w;
      } else if (flake.y < -flake.r - 120) {
        flake.y = snow.h + flake.r;
      }
    }
  }

  function drawSnow(time) {
    var ctx = snow.ctx;
    var width = snow.w;
    var height = snow.h;
    if (!ctx || width <= 0 || height <= 0) return;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#ffffff';

    for (var i = 0; i < snow.flakes.length; i += 1) {
      var flake = snow.flakes[i];
      if (flake.x < -8 || flake.x > width + 8) continue;
      if (flake.y < -8 || flake.y > height + 8) continue;

      var twinkle = 0.85 + 0.15 * Math.sin(time * flake.tw + flake.twPhase);
      var alpha = flake.alpha * twinkle;

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.r, 0, TAU);
      ctx.fill();

      if (flake.r > 1.6) {
        ctx.globalAlpha = alpha * 0.15;
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.r * 2.6, 0, TAU);
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }

  function stepSnowfall(timestamp) {
    if (!snow.running) return;

    var time = timestamp / 1000;
    var dt = snow.lastT > 0 ? time - snow.lastT : 0.016;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.06) dt = 0.06;
    snow.lastT = time;

    updateSnow(dt, time);
    drawSnow(time);

    snow.raf = window.requestAnimationFrame(stepSnowfall);
  }

  function startSnowfall() {
    if (snow.running || !snow.ctx) return;
    if (!(snow.w > 0) || !(snow.h > 0)) return;
    snow.running = true;
    snow.lastT = 0;
    snow.raf = window.requestAnimationFrame(stepSnowfall);
  }

  function stopSnowfall() {
    snow.running = false;
    snow.lastT = 0;
    if (snow.raf) {
      window.cancelAnimationFrame(snow.raf);
      snow.raf = 0;
    }
  }

  // ----------------------------------------------------------------- sparkles

  function ensureSparkleLayer() {
    if (sparkle.layer && sparkle.layer.parentNode) return sparkle.layer;

    var layer = document.getElementById('sparkle-layer');
    if (!layer) {
      var parent = document.body || document.documentElement;
      if (!parent) return null;
      layer = document.createElement('div');
      layer.id = 'sparkle-layer';
      layer.className = 'sparkle-layer';
      layer.setAttribute('aria-hidden', 'true');
      parent.appendChild(layer);
    }

    layer.style.position = 'fixed';
    layer.style.top = '0';
    layer.style.right = '0';
    layer.style.bottom = '0';
    layer.style.left = '0';
    layer.style.zIndex = '7';
    layer.style.pointerEvents = 'none';
    layer.style.overflow = 'hidden';

    sparkle.layer = layer;
    return layer;
  }

  function registerSparkle(element, duration) {
    while (sparkle.active.length >= sparkle.max) {
      disposeSparkle(sparkle.active[0]);
    }
    var record = { el: element, anim: null, timer: 0, done: false };
    sparkle.active.push(record);
    if (duration > 0) {
      record.timer = window.setTimeout(function () {
        disposeSparkle(record);
      }, duration + 420);
    }
    return record;
  }

  function disposeSparkle(record) {
    if (!record || record.done) return;
    record.done = true;

    if (record.timer) {
      window.clearTimeout(record.timer);
      record.timer = 0;
    }

    var animation = record.anim;
    record.anim = null;
    if (animation) {
      try {
        animation.onfinish = null;
        animation.oncancel = null;
        animation.cancel();
      } catch (error) {
        // The animation may already be gone; nothing else to release.
      }
    }

    var element = record.el;
    record.el = null;
    if (element && element.parentNode) element.parentNode.removeChild(element);

    var index = sparkle.active.indexOf(record);
    if (index !== -1) sparkle.active.splice(index, 1);
  }

  function burstSparkles(x, y) {
    var layer = ensureSparkleLayer();
    if (!layer) return;

    var viewportWidth = window.innerWidth || 0;
    var viewportHeight = window.innerHeight || 0;
    if (viewportWidth > 32) x = clamp(x, 16, viewportWidth - 16);
    if (viewportHeight > 32) y = clamp(y, 16, viewportHeight - 16);

    var reduced = sparkle.reduced;
    var count = 24 + Math.floor(Math.random() * 11); // 24-34 warm particles

    spawnGlow(layer, x, y, reduced);

    for (var i = 0; i < count; i += 1) {
      var angle = (i / count) * TAU + (Math.random() - 0.5) * 0.6;
      var distance = (reduced ? 20 : 26) + Math.random() * (reduced ? 34 : 62);
      spawnParticle(layer, x, y, angle, distance, Math.random() < 0.42, reduced);
    }
  }

  function spawnGlow(layer, x, y, reduced) {
    var size = 120;
    var element = document.createElement('span');
    element.className = 'sparkle-glow';
    element.style.position = 'absolute';
    element.style.left = x - size / 2 + 'px';
    element.style.top = y - size / 2 + 'px';
    element.style.width = size + 'px';
    element.style.height = size + 'px';
    element.style.borderRadius = '50%';
    element.style.background =
      'radial-gradient(circle, rgba(255, 226, 160, 0.85) 0%, rgba(255, 190, 110, 0.4) 38%, rgba(255, 170, 90, 0) 72%)';
    element.style.pointerEvents = 'none';
    element.style.opacity = '0';
    layer.appendChild(element);

    var duration = reduced ? 420 : 560;
    var record = registerSparkle(element, duration);
    var animation = null;

    if (typeof element.animate === 'function') {
      try {
        animation = element.animate(
          [
            { transform: 'scale(0.35)', opacity: 0.95 },
            { transform: 'scale(0.9)', opacity: 0.5, offset: 0.5 },
            { transform: 'scale(1.25)', opacity: 0 }
          ],
          { duration: duration, easing: 'ease-out', fill: 'forwards' }
        );
        record.anim = animation;
        animation.onfinish = function () {
          disposeSparkle(record);
        };
        animation.oncancel = function () {
          disposeSparkle(record);
        };
      } catch (error) {
        animation = null;
      }
    }

    if (!animation) {
      element.style.transition = 'opacity ' + duration + 'ms ease-out';
      element.style.opacity = '0.9';
      window.setTimeout(function () {
        element.style.opacity = '0';
      }, Math.round(duration * 0.4));
    }
  }

  function spawnParticle(layer, x, y, angle, distance, isStar, reduced) {
    var size = isStar ? 5 + Math.random() * 6 : 3 + Math.random() * 4;
    var element = document.createElement('span');
    element.className = 'sparkle-particle';
    element.style.position = 'absolute';
    element.style.left = x - size / 2 + 'px';
    element.style.top = y - size / 2 + 'px';
    element.style.width = size + 'px';
    element.style.height = size + 'px';
    element.style.background = SPARKLE_COLORS[(Math.random() * SPARKLE_COLORS.length) | 0];
    element.style.pointerEvents = 'none';
    element.style.willChange = 'transform, opacity';
    element.style.opacity = '0';

    if (isStar) {
      element.style.clipPath =
        'polygon(50% 0%, 62% 35%, 100% 38%, 70% 60%, 80% 100%, 50% 76%, 20% 100%, 30% 60%, 0% 38%, 38% 35%)';
    } else {
      element.style.borderRadius = '50%';
      element.style.boxShadow = '0 0 6px rgba(255, 199, 112, 0.85)';
    }

    layer.appendChild(element);

    var dx = Math.cos(angle) * distance;
    var dy = Math.sin(angle) * distance - (reduced ? 6 : 14);
    var rotation = (Math.random() * 2 - 1) * 170;
    var endScale = 0.15 + Math.random() * 0.35;
    var duration = reduced ? 420 + Math.random() * 220 : 650 + Math.random() * 420;

    var record = registerSparkle(element, duration);
    var animation = null;

    if (typeof element.animate === 'function') {
      try {
        animation = element.animate(
          [
            { transform: 'translate(0px, 0px) scale(0.2) rotate(0deg)', opacity: 0 },
            {
              transform:
                'translate(' +
                (dx * 0.32).toFixed(1) +
                'px, ' +
                (dy * 0.32).toFixed(1) +
                'px) scale(1) rotate(' +
                (rotation * 0.3).toFixed(1) +
                'deg)',
              opacity: 1,
              offset: 0.22
            },
            {
              transform:
                'translate(' +
                dx.toFixed(1) +
                'px, ' +
                dy.toFixed(1) +
                'px) scale(' +
                endScale.toFixed(2) +
                ') rotate(' +
                rotation.toFixed(1) +
                'deg)',
              opacity: 0
            }
          ],
          {
            duration: duration,
            easing: 'cubic-bezier(0.12, 0.72, 0.24, 1)',
            fill: 'forwards'
          }
        );
        record.anim = animation;
        animation.onfinish = function () {
          disposeSparkle(record);
        };
        animation.oncancel = function () {
          disposeSparkle(record);
        };
      } catch (error) {
        animation = null;
      }
    }

    if (!animation) {
      element.style.transition = 'opacity ' + Math.round(duration * 0.6) + 'ms ease-out';
      element.style.opacity = '0.95';
      window.setTimeout(function () {
        element.style.opacity = '0';
      }, Math.round(duration * 0.35));
    }
  }

  // ------------------------------------------------------------- house lights

  function initHouses() {
    var houses = document.querySelectorAll('.house');
    if (!houses || !houses.length) return;
    for (var i = 0; i < houses.length; i += 1) bindHouse(houses[i]);
  }

  function isNestedControl(target, house) {
    if (!target || !target.closest) return false;
    var control = target.closest('a, button, input, select, textarea');
    return Boolean(control && control !== house);
  }

  function isNativeActivator(element) {
    var tag = element && element.tagName ? element.tagName.toUpperCase() : '';
    return tag === 'BUTTON' || tag === 'A';
  }

  function bindHouse(house) {
    if (!house || !house.addEventListener) return;

    if (house.classList) {
      house.setAttribute('aria-pressed', house.classList.contains('lit') ? 'true' : 'false');
    }

    house.addEventListener('click', function (event) {
      if (event && typeof event.button === 'number' && event.button !== 0) return;
      if (isNestedControl(event && event.target, house)) return;
      toggleHouse(house, event);
    });

    house.addEventListener('keydown', function (event) {
      if (!event) return;
      var key = event.key;
      var activates =
        key === 'Enter' || key === ' ' || key === 'Spacebar' || event.code === 'Space';
      if (!activates) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.repeat) {
        event.preventDefault();
        return;
      }
      if (isNestedControl(event.target, house)) return;
      if (isNativeActivator(house)) return; // Native buttons already emit a click.
      event.preventDefault();
      toggleHouse(house, null);
    });
  }

  function toggleHouse(house, event) {
    if (!house || !house.classList) return;

    var lit = house.classList.toggle('lit');
    house.setAttribute('aria-pressed', lit ? 'true' : 'false');

    var point = null;
    if (event) {
      var clientX = event.clientX;
      var clientY = event.clientY;
      if (typeof clientX === 'number' && typeof clientY === 'number' && (clientX > 1 || clientY > 1)) {
        point = { x: clientX, y: clientY };
      }
    }

    if (!point) {
      var rect = null;
      try {
        rect = house.getBoundingClientRect();
      } catch (error) {
        rect = null;
      }
      if (rect && rect.width > 0 && rect.height > 0) {
        point = { x: rect.left + rect.width / 2, y: rect.top + rect.height * 0.42 };
      } else {
        point = {
          x: (window.innerWidth || 800) / 2,
          y: (window.innerHeight || 600) * 0.55
        };
      }
    }

    burstSparkles(point.x, point.y);
  }

  // --------------------------------------------------------- time-of-day UI

  function initTimeSwitcher() {
    var controls = document.getElementById('time-controls');
    var scope = controls || document;
    var found = scope.querySelectorAll('.time-btn[data-mode]');
    var buttons = [];
    var i;

    for (i = 0; i < found.length; i += 1) {
      if (MODES.indexOf(readMode(found[i])) !== -1) buttons.push(found[i]);
    }
    if (!buttons.length) return;

    timeButtons = buttons;

    var body = document.body;
    var mode = body && body.dataset ? body.dataset.mode : '';
    if (MODES.indexOf(mode) === -1) {
      mode = 'day';
      if (body) body.dataset.mode = 'day';
    }
    applyPressed(buttons, mode);

    for (i = 0; i < buttons.length; i += 1) bindTimeButton(buttons[i], buttons);
  }

  function applyPressed(buttons, mode) {
    for (var i = 0; i < buttons.length; i += 1) {
      var button = buttons[i];
      var pressed = readMode(button) === mode ? 'true' : 'false';
      if (button.getAttribute('aria-pressed') !== pressed) {
        button.setAttribute('aria-pressed', pressed);
      }
    }
  }

  function dispatchMode(mode) {
    var detail = { mode: mode };
    var event = null;
    try {
      event = new CustomEvent('gingerbread:mode', { detail: detail });
    } catch (error) {
      event = document.createEvent('CustomEvent');
      event.initCustomEvent('gingerbread:mode', false, false, detail);
    }
    window.dispatchEvent(event);
  }

  function activateMode(mode, buttons) {
    if (MODES.indexOf(mode) === -1) return;
    var body = document.body;
    if (!body) return;

    body.dataset.mode = mode;
    applyPressed(buttons, mode);
    dispatchMode(mode);
    announceAtmosphere();
  }

  function bindTimeButton(button, buttons) {
    button.addEventListener('click', function () {
      activateMode(readMode(button), buttons);
    });

    button.addEventListener('keydown', function (event) {
      if (!event) return;
      var key = event.key;
      if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;

      var index = buttons.indexOf(button);
      if (index === -1) return;

      event.preventDefault();
      var nextIndex;
      if (key === 'Home') nextIndex = 0;
      else if (key === 'End') nextIndex = buttons.length - 1;
      else nextIndex = (index + (key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;

      var next = buttons[nextIndex];
      if (!next) return;
      try {
        next.focus({ preventScroll: true });
      } catch (error) {
        next.focus();
      }
      activateMode(readMode(next), buttons);
    });
  }

  // ------------------------------------------------- snow + keyboard shortcuts

  function labelFor(value) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function readIntensity(element) {
    var value = element && element.dataset ? element.dataset.intensity : '';
    return SNOW_INTENSITIES[value] ? value : DEFAULT_SNOW;
  }

  function nextIntensity(current) {
    var index = SNOW_ORDER.indexOf(current);
    if (index === -1) index = SNOW_ORDER.indexOf(DEFAULT_SNOW);
    return SNOW_ORDER[(index + 1) % SNOW_ORDER.length];
  }

  function announceAtmosphere() {
    var status = document.getElementById('atmosphere-status');
    if (!status) return;

    var mode = document.body && document.body.dataset ? document.body.dataset.mode : 'day';
    if (MODES.indexOf(mode) === -1) mode = 'day';

    var intensity = snow.intensity;
    if (!SNOW_INTENSITIES[intensity]) intensity = DEFAULT_SNOW;

    var text =
      'Lighting mode: ' + labelFor(mode) + '. Snow intensity: ' + labelFor(intensity) + '.';
    if (status.textContent !== text) status.textContent = text;
  }

  function setSnowIntensity(level, initial) {
    var value = SNOW_INTENSITIES[level] ? level : DEFAULT_SNOW;
    snow.intensity = value;
    snow.intensityFactor = SNOW_INTENSITIES[value].factor;

    var button = snow.button || document.getElementById('snow-toggle');
    if (button) {
      if (button.dataset) button.dataset.intensity = value;
      else button.setAttribute('data-intensity', value);

      var label = button.querySelector('.snow-toggle-label');
      var text = 'Snow: ' + SNOW_INTENSITIES[value].label;
      if (label && label.textContent !== text) label.textContent = text;

      var name = 'Snow intensity: ' + SNOW_INTENSITIES[value].label + ' (press S to change)';
      if (button.getAttribute('aria-label') !== name) button.setAttribute('aria-label', name);
    }

    if (snow.ctx) syncFlakes();
    if (snow.canvas) {
      if (snow.canvas.dataset) snow.canvas.dataset.intensity = value;
      else snow.canvas.setAttribute('data-intensity', value);
    }
    if (!document.hidden) startSnowfall();

    if (!initial) announceAtmosphere();
  }

  function initSnowControl() {
    var button = document.getElementById('snow-toggle');
    snow.button = button || null;

    if (button) {
      button.addEventListener('click', function () {
        setSnowIntensity(nextIntensity(snow.intensity), false);
      });
    }

    setSnowIntensity(button ? readIntensity(button) : DEFAULT_SNOW, true);
    announceAtmosphere();
  }

  function isTypingTarget(target) {
    if (!target) return false;
    var element = target.nodeType === 1 ? target : target.parentElement;
    if (!element || typeof element.closest !== 'function') return false;
    return Boolean(
      element.closest(
        'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
      )
    );
  }

  function isPlainShortcut(event, key) {
    if (!event) return false;
    if (event.repeat) return false;
    if (event.ctrlKey || event.altKey || event.metaKey) return false;
    if (event.isComposing) return false;
    if (!event.key || event.key.toLowerCase() !== key) return false;
    if (event.defaultPrevented) return false;
    return !isTypingTarget(event.target);
  }

  function initKeyboardShortcuts() {
    document.addEventListener('keydown', function (event) {
      if (isPlainShortcut(event, 'n')) {
        var body = document.body;
        var mode = body && body.dataset ? body.dataset.mode : 'day';
        var index = MODES.indexOf(mode);
        if (index === -1) index = 0;
        activateMode(MODES[(index + 1) % MODES.length], timeButtons);
        event.preventDefault();
        return;
      }

      if (isPlainShortcut(event, 's')) {
        setSnowIntensity(nextIntensity(snow.intensity), false);
        event.preventDefault();
      }
    });
  }

  // -------------------------------------------------------------------- boot

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
