/* Gingerbread Village — decorator.js
 * A small, dependency-free decoration tool for the village.
 * Inline SVG artwork only; no images, fonts or network requests.
 */
(function () {
  'use strict';

  var MAX_ITEMS = 40;
  var MAX_ACTIONS = 100;
  var REMOVE_AFTER_MS = 90;
  var MAX_NOTICE_MS = 1500;
  var BASE_Y = 84; // shared artwork transform origin near the ground line

  var TYPE_LABEL = {
    snowman: 'snowman',
    tree: 'tree',
    candycane: 'candy cane'
  };

  /* ------------------------------------------------------------------ */
  /* Inline SVG artwork (viewBox 0 0 64 88 for every type)              */
  /* ------------------------------------------------------------------ */

  var ART = {
    snowman: [
      '<ellipse cx="32" cy="85.5" rx="18" ry="2.2" fill="rgba(28,54,78,0.22)"/>',
      '<ellipse cx="32" cy="72" rx="18.5" ry="15" fill="#e8f2fd" stroke="#c9dcee" stroke-width="1"/>',
      '<ellipse cx="32" cy="70.5" rx="16" ry="12.6" fill="#f8fcff"/>',
      '<circle cx="32" cy="50" r="12.8" fill="#f1f8ff" stroke="#c9dcee" stroke-width="1"/>',
      '<path d="M24 42.7a12.8 12.8 0 0 0 16 15.9 13.4 13.4 0 0 1-16-15.9z" fill="#dcebfa" opacity=".7"/>',
      '<circle cx="32" cy="28" r="10.2" fill="#f8fcff" stroke="#c9dcee" stroke-width="1"/>',
      '<path d="M24.5 30.5a10.2 10.2 0 0 0 9 7.4 10.4 10.4 0 0 1-9-7.4z" fill="#dcebfa" opacity=".6"/>',
      '<path d="M20.5 47.5 10 39.5m2.6 0-1.9-3.6M10 39.5l1.6 3.4" stroke="#8a5a3b" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
      '<path d="M43.5 47.5 54 39m-2.6 0 1.9-3.6M54 39l-1.6 3.4" stroke="#8a5a3b" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
      '<path d="M22.4 39.4c6.3 2.6 13 2.6 19.2 0l-.7-4.4c-5.8 2.2-11.9 2.2-17.7 0z" fill="#d7433d"/>',
      '<path d="M39.6 38.4c2.8 1.4 4.2 4.4 3.5 8.3l-4.1-.8c.7-3 .1-4.9-1.3-6z" fill="#c33530"/>',
      '<path d="M37.6 46.5l-1.7 3M39.6 46.9l-1.3 3.2" stroke="#b82f2b" stroke-width="1.1" stroke-linecap="round"/>',
      '<rect x="21.8" y="16.6" width="20.4" height="4.4" rx="2.2" fill="#3b2a24"/>',
      '<rect x="25.4" y="6.2" width="13.2" height="12" rx="2" fill="#4a352c"/>',
      '<rect x="25.4" y="13.6" width="13.2" height="3.1" fill="#d7433d"/>',
      '<circle cx="28.4" cy="27" r="1.5" fill="#332a26"/>',
      '<circle cx="35.6" cy="27" r="1.5" fill="#332a26"/>',
      '<path d="M32 28.9l7.1 2.1-7.1 1.8z" fill="#f2942f"/>',
      '<circle cx="28.8" cy="33.2" r=".9" fill="#4a3a33"/>',
      '<circle cx="32" cy="34.6" r=".9" fill="#4a3a33"/>',
      '<circle cx="35.2" cy="33.2" r=".9" fill="#4a3a33"/>',
      '<circle cx="32" cy="49.6" r="1.4" fill="#4a3a33"/>',
      '<circle cx="32" cy="55.4" r="1.4" fill="#4a3a33"/>',
      '<path d="M28.5 65.5c2.4 1 4.6 1 7 0" stroke="#c9dcf0" stroke-width="1.2" stroke-linecap="round" fill="none"/>'
    ].join(''),
    tree: [
      '<ellipse cx="32" cy="85.4" rx="17" ry="2.2" fill="rgba(28,54,78,0.2)"/>',
      '<rect x="28.5" y="74" width="7" height="10" rx="1.6" fill="#7c4c30"/>',
      '<path d="M28.5 77.5h7M28.5 81h7" stroke="#683d25" stroke-width="1" opacity=".5"/>',
      '<path d="M32 46 3.5 76h57z" fill="#2c6f47"/>',
      '<path d="M32 38 8 66h48z" fill="#357e50"/>',
      '<path d="M32 29.5 12.5 56h39z" fill="#3f8f5a"/>',
      '<path d="M32 21 16 45h32z" fill="#4a9c63"/>',
      '<path d="M32 21 16 45h32z" fill="none" stroke="#63b07a" stroke-width=".8" opacity=".7"/>',
      '<g fill="#eef7ff" opacity=".95">',
      '<circle cx="8" cy="74.6" r="2.6"/><circle cx="17" cy="75.2" r="3"/><circle cx="26" cy="74.6" r="2.5"/>',
      '<circle cx="38" cy="75.2" r="2.8"/><circle cx="48" cy="74.6" r="2.6"/><circle cx="56" cy="75.2" r="2.4"/>',
      '<circle cx="12.5" cy="64.6" r="2.4"/><circle cx="21" cy="65.2" r="2.8"/><circle cx="30" cy="64.6" r="2.4"/>',
      '<circle cx="43" cy="65.2" r="2.6"/><circle cx="52" cy="64.6" r="2.3"/>',
      '<circle cx="17" cy="54.6" r="2.3"/><circle cx="26" cy="55.2" r="2.6"/><circle cx="37" cy="54.6" r="2.3"/>',
      '<circle cx="47" cy="54.8" r="2.1"/><circle cx="20" cy="43.8" r="2.1"/><circle cx="32" cy="45" r="2.4"/>',
      '<circle cx="44" cy="43.8" r="2.1"/>',
      '</g>',
      '<path d="M18 58q14 6 28 0" stroke="#f6d9a0" stroke-width="1.3" stroke-dasharray="3 4" stroke-linecap="round" fill="none" opacity=".9"/>',
      '<circle cx="20" cy="61" r="2.1" fill="#d7433d"/>',
      '<circle cx="42" cy="57.5" r="2" fill="#f2b93b"/>',
      '<circle cx="27" cy="69" r="2" fill="#e86f5f"/>',
      '<circle cx="46" cy="68" r="1.9" fill="#f2b93b"/>',
      '<circle cx="34" cy="49" r="1.7" fill="#d7433d"/>',
      '<circle cx="32" cy="14" r="7.6" fill="rgba(247,205,90,0.22)"/>',
      '<path d="M32 6.5l1.5 4.7 4.9.1-3.9 3 1.4 4.7-3.9-3-3.9 3 1.4-4.7-3.9-3 4.9-.1z" fill="#f6c945" stroke="#e0a92e" stroke-width=".7" stroke-linejoin="round"/>'
    ].join(''),
    candycane: [
      '<ellipse cx="37" cy="85.6" rx="12.5" ry="2.2" fill="rgba(28,54,78,0.2)"/>',
      '<path d="M40 82V36C40 20.5 22 20 20.5 32.5 19.7 40 26 48 34.5 44.5" stroke="#d8c3ba" stroke-width="14.5" stroke-linecap="round" fill="none" opacity=".55"/>',
      '<path d="M40 82V36C40 20.5 22 20 20.5 32.5 19.7 40 26 48 34.5 44.5" stroke="#fdfbf8" stroke-width="12.5" stroke-linecap="round" fill="none"/>',
      '<path d="M40 82V36C40 20.5 22 20 20.5 32.5 19.7 40 26 48 34.5 44.5" stroke="#d9403f" stroke-width="12.5" stroke-linecap="butt" stroke-dasharray="7 10" fill="none"/>',
      '<path d="M35.8 77V38" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".38"/>',
      '<path d="M22.5 33.5c.4-3.4 3.1-5.9 6.3-6.5" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" fill="none" opacity=".4"/>'
    ].join('')
  };

  /* ------------------------------------------------------------------ */
  /* Toolbar markup (class names and IDs fixed by the build contract)   */
  /* ------------------------------------------------------------------ */

  var ICONS = {
    snowman:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<circle cx="12" cy="16.6" r="4.6"/><circle cx="12" cy="9.6" r="3.4"/>' +
      '<path d="M9.4 6.9h5.2M10.4 6.9V4.6h3.2v2.3"/>' +
      '<path d="M8.4 12.1c2.4 1 4.8 1 7.2 0"/><path d="M12 9.3l1.3.7"/>' +
      '</svg>',
    tree:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M12 3.6l3.4 5H8.6z" fill="currentColor" fill-opacity=".16"/>' +
      '<path d="M12 8.6l4.4 6.1H7.6z" fill="currentColor" fill-opacity=".16"/>' +
      '<path d="M12 13.7l5.2 6.2H6.8z" fill="currentColor" fill-opacity=".16"/>' +
      '<path d="M12 19.9v2.4"/>' +
      '</svg>',
    candycane:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" focusable="false">' +
      '<path d="M14.8 20.6V9.7c0-3.4-5-3.4-5 0 0 2 1.9 3.1 3.4 2.6"/>' +
      '<path d="M12.4 18.4h2.2M12.2 15.6h2.3M12 12.8h2.1M10.7 10h1.6" stroke-width="1.2"/>' +
      '</svg>'
  };

  function toolbarMarkup() {
    return [
      '<div id="decorator-panel" class="decorator-panel" role="toolbar" aria-label="Village decorator">',
      '  <span class="decorator-label">Decorate:</span>',
      '  <button type="button" class="decor-btn" data-type="snowman" aria-pressed="true" aria-label="Add a snowman">',
      '    <span class="decor-btn-icon" aria-hidden="true">' + ICONS.snowman + '</span>',
      '    <span class="decor-btn-text">Snowman</span>',
      '  </button>',
      '  <button type="button" class="decor-btn" data-type="tree" aria-pressed="false" aria-label="Add a Christmas tree">',
      '    <span class="decor-btn-icon" aria-hidden="true">' + ICONS.tree + '</span>',
      '    <span class="decor-btn-text">Tree</span>',
      '  </button>',
      '  <button type="button" class="decor-btn" data-type="candycane" aria-pressed="false" aria-label="Add a candy cane">',
      '    <span class="decor-btn-icon" aria-hidden="true">' + ICONS.candycane + '</span>',
      '    <span class="decor-btn-text">Candy cane</span>',
      '  </button>',
      '  <span class="decorator-sep" aria-hidden="true"></span>',
      '  <button type="button" id="decor-undo" class="decor-action">Undo</button>',
      '  <button type="button" id="decor-reset" class="decor-action">Reset</button>',
      '  <span id="decor-count" class="decor-count" role="status" aria-live="polite">0 items</span>',
      '</div>'
    ].join('\n');
  }

  /* ------------------------------------------------------------------ */
  /* Helpers                                                            */
  /* ------------------------------------------------------------------ */

  function clamp(value, min, max) {
    if (!Number.isFinite(value)) return min;
    if (min > max) return (min + max) / 2;
    return Math.min(max, Math.max(min, value));
  }

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function round(value, places) {
    var factor = Math.pow(10, places);
    return Math.round(value * factor) / factor;
  }

  function countLabel(count) {
    return count === 1 ? '1 item' : count + ' items';
  }

  function svgFor(type, rotation, scale) {
    var transform =
      'rotate(' + rotation + ' 32 ' + BASE_Y + ') ' +
      'translate(32 ' + BASE_Y + ') scale(' + scale + ') translate(-32 -' + BASE_Y + ')';
    return (
      '<svg class="decor-item-art" viewBox="0 0 64 88" aria-hidden="true" focusable="false">' +
      '<g transform="' + transform + '">' + ART[type] + '</g>' +
      '</svg>'
    );
  }

  /* ------------------------------------------------------------------ */
  /* Initialisation                                                     */
  /* ------------------------------------------------------------------ */

  function init() {
    // Idempotent: never inject the toolbar twice.
    if (document.getElementById('decorator-panel')) return;

    var mount = document.getElementById('decorator-mount');
    if (!mount) return;

    var ground = document.getElementById('ground');
    var layer = document.getElementById('decor-layer');
    if (!ground || !layer) return;
    if (layer.__gingerbreadDecorator) return;

    mount.innerHTML = toolbarMarkup();

    var panel = mount.querySelector('#decorator-panel');
    if (!panel) return;

    var countEl = panel.querySelector('#decor-count');
    var undoBtn = panel.querySelector('#decor-undo');
    var resetBtn = panel.querySelector('#decor-reset');
    var typeButtons = Array.prototype.slice.call(panel.querySelectorAll('.decor-btn'));
    if (!countEl || !undoBtn || !resetBtn || typeButtons.length === 0) return;

    var selectedType = 'snowman';
    var placed = [];                 // records in logical stacking order
    var actions = [];                // undo stack: {kind:'add'|'remove', ...}
    var removalTimers = new Set();   // pending fade-out timers
    var maxNoticeTimer = 0;

    /* ----- selection ------------------------------------------------ */

    function setSelectedType(type) {
      if (!TYPE_LABEL[type]) return;
      selectedType = type;
      typeButtons.forEach(function (button) {
        button.setAttribute('aria-pressed', button.dataset.type === type ? 'true' : 'false');
      });
    }

    function focusSelectedButton() {
      var button = panel.querySelector('.decor-btn[aria-pressed="true"]') ||
        panel.querySelector('.decor-btn');
      if (button) button.focus();
    }

    typeButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        setSelectedType(button.dataset.type);
      });
    });

    /* ----- undo/reset state ---------------------------------------- */

    function updateUndoState() {
      var shouldDisable = actions.length === 0;
      if (undoBtn.disabled === shouldDisable) return;
      var hadFocus = document.activeElement === undoBtn;
      undoBtn.disabled = shouldDisable;
      if (hadFocus && shouldDisable) focusSelectedButton();
    }

    function cancelMaxNotice() {
      if (maxNoticeTimer) {
        clearTimeout(maxNoticeTimer);
        maxNoticeTimer = 0;
      }
    }

    function updateCount() {
      cancelMaxNotice();
      countEl.textContent = countLabel(placed.length);
      updateUndoState();
    }

    function showMaxNotice() {
      cancelMaxNotice();
      countEl.textContent = MAX_ITEMS + ' items max';
      maxNoticeTimer = setTimeout(function () {
        maxNoticeTimer = 0;
        countEl.textContent = countLabel(placed.length);
      }, MAX_NOTICE_MS);
    }

    function pushAction(action) {
      actions.push(action);
      if (actions.length > MAX_ACTIONS) actions.shift();
      updateUndoState();
    }

    /* ----- item lifecycle ------------------------------------------ */

    function cancelRemovalTimer(record) {
      if (!record.removeTimer) return;
      clearTimeout(record.removeTimer);
      removalTimers.delete(record.removeTimer);
      record.removeTimer = 0;
    }

    function buildItem(type, rotation, scale) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'decor-item decor-item--' + type;
      item.dataset.type = type;
      item.setAttribute('aria-label', 'Remove ' + TYPE_LABEL[type]);
      item.style.left = '50%';
      item.style.bottom = '50%';
      item.innerHTML = svgFor(type, rotation, scale);
      return item;
    }

    function clampPosition(item, xPercent, yPercent) {
      var rect = ground.getBoundingClientRect();
      var x = Number.isFinite(xPercent) ? xPercent : 50;
      var y = Number.isFinite(yPercent) ? yPercent : 50;
      var width = item.offsetWidth || 0;
      var viewportWidth = window.innerWidth || document.documentElement.clientWidth;
      var viewportHeight = window.innerHeight || document.documentElement.clientHeight;

      // Keep the whole item inside both the ground and the visible viewport
      // (the ground is intentionally a little wider/taller than the screen).
      if (rect.width > 0 && width > 0) {
        var halfWidth = width / 2;
        var minCenter = Math.max(rect.left, 0) + halfWidth + 1;
        var maxCenter = Math.min(rect.right, viewportWidth) - halfWidth - 1;
        if (maxCenter < minCenter) minCenter = maxCenter = (rect.left + rect.right) / 2;

        var center = rect.left + (x / 100) * rect.width;
        center = clamp(center, minCenter, maxCenter);
        x = ((center - rect.left) / rect.width) * 100;
      } else {
        x = clamp(x, 4, 96);
      }

      // Base of the item sits on the clicked point; keep that point on screen.
      if (rect.height > 0) {
        var base = rect.bottom - (y / 100) * rect.height;
        base = clamp(base, rect.top + 1, Math.min(rect.bottom - 1, viewportHeight - 2));
        y = ((rect.bottom - base) / rect.height) * 100;
      } else {
        y = clamp(y, 2, 96);
      }

      return { x: x, y: y };
    }

    function placeDecoration(type, xPercent, yPercent) {
      if (placed.length >= MAX_ITEMS) {
        showMaxNotice();
        return;
      }

      var rotation = round(randomBetween(-5, 5), 1);
      var scale = round(randomBetween(0.94, 1.06), 2);
      var item = buildItem(type, rotation, scale);

      layer.appendChild(item);

      var position = clampPosition(item, xPercent, yPercent);
      item.style.left = position.x.toFixed(2) + '%';
      item.style.bottom = position.y.toFixed(2) + '%';

      var record = {
        el: item,
        type: type,
        x: position.x,
        y: position.y,
        removeTimer: 0
      };
      placed.push(record);
      pushAction({ kind: 'add', record: record });
      updateCount();
    }

    function removeItem(item) {
      var index = -1;
      for (var i = 0; i < placed.length; i += 1) {
        if (placed[i].el === item) {
          index = i;
          break;
        }
      }
      if (index === -1) return;

      var record = placed[index];
      if (record.removeTimer) return; // already leaving

      var hadFocus = document.activeElement === item;
      placed.splice(index, 1);
      pushAction({ kind: 'remove', record: record, index: index });
      updateCount();

      item.classList.add('is-leaving');
      if (hadFocus) focusSelectedButton();
      item.setAttribute('tabindex', '-1');
      item.setAttribute('aria-hidden', 'true');

      var timer = setTimeout(function () {
        removalTimers.delete(timer);
        record.removeTimer = 0;
        if (item.parentNode) item.parentNode.removeChild(item);
      }, REMOVE_AFTER_MS);
      record.removeTimer = timer;
      removalTimers.add(timer);
    }

    function undoLast() {
      if (actions.length === 0) return;

      var action = actions.pop();

      if (action.kind === 'add') {
        var added = action.record;
        var addedIndex = placed.indexOf(added);
        if (addedIndex !== -1) placed.splice(addedIndex, 1);
        cancelRemovalTimer(added);
        if (added.el === document.activeElement) focusSelectedButton();
        if (added.el.parentNode) added.el.parentNode.removeChild(added.el);
      } else if (action.kind === 'remove') {
        var removed = action.record;
        cancelRemovalTimer(removed);
        removed.el.classList.remove('is-leaving');
        removed.el.removeAttribute('aria-hidden');
        removed.el.removeAttribute('tabindex');

        var insertAt = clamp(action.index, 0, placed.length);
        if (!removed.el.parentNode) {
          var next = placed[insertAt];
          if (next && next.el.parentNode === layer) {
            layer.insertBefore(removed.el, next.el);
          } else {
            layer.appendChild(removed.el);
          }
        }
        placed.splice(insertAt, 0, removed);
      }

      updateCount();
    }

    function resetAll() {
      var focusWasInside = layer.contains(document.activeElement);

      cancelMaxNotice();
      removalTimers.forEach(function (timer) {
        clearTimeout(timer);
      });
      removalTimers.clear();
      placed.forEach(function (record) {
        record.removeTimer = 0;
      });
      placed.length = 0;
      actions.length = 0;

      var items = layer.querySelectorAll('.decor-item');
      for (var i = 0; i < items.length; i += 1) {
        if (items[i].parentNode) items[i].parentNode.removeChild(items[i]);
      }

      updateCount();
      if (focusWasInside) focusSelectedButton();
    }

    /* ----- pointer handling ---------------------------------------- */

    function onGroundClick(event) {
      if (event.defaultPrevented) return;

      var target = event.target;
      if (!(target instanceof Element)) return;

      // Placed items manage their own removal; houses and controls are never placements.
      if (target.closest('.decor-item')) return;
      if (target.closest('.house')) return;
      if (target.closest('button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]')) {
        return;
      }

      var rect = ground.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;

      var hasPoint = event.clientX !== 0 || event.clientY !== 0;
      var xPercent = hasPoint ? ((event.clientX - rect.left) / rect.width) * 100 : 50;
      var yPercent = hasPoint ? ((rect.bottom - event.clientY) / rect.height) * 100 : 46;

      placeDecoration(selectedType, xPercent, yPercent);
    }

    layer.addEventListener('click', function (event) {
      var target = event.target;
      if (!(target instanceof Element)) return;
      var item = target.closest('.decor-item');
      if (!item || !layer.contains(item)) return;
      event.stopPropagation();
      removeItem(item);
    });

    ground.addEventListener('click', onGroundClick);

    undoBtn.addEventListener('click', undoLast);
    resetBtn.addEventListener('click', resetAll);

    /* ----- keyboard niceties --------------------------------------- */

    panel.addEventListener('keydown', function (event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      var key = event.key;
      if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return;

      var buttons = Array.prototype.slice.call(panel.querySelectorAll('button'))
        .filter(function (button) { return !button.disabled; });
      var index = buttons.indexOf(document.activeElement);
      if (index === -1) return;

      event.preventDefault();
      var nextIndex;
      if (key === 'Home') nextIndex = 0;
      else if (key === 'End') nextIndex = buttons.length - 1;
      else if (key === 'ArrowRight') nextIndex = (index + 1) % buttons.length;
      else nextIndex = (index - 1 + buttons.length) % buttons.length;

      buttons[nextIndex].focus();
    });

    // Initial state (markup already matches, but normalise defensively).
    setSelectedType('snowman');
    countEl.textContent = countLabel(0);
    updateUndoState();
    layer.__gingerbreadDecorator = true;
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
