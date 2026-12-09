# Gingerbread Village — build contract

Three agents build one app in parallel. Follow this contract exactly so the files snap together. If a change to the contract is genuinely needed, message the orchestrator; do not edit another agent's file.

## Goal

A cozy, interactive 2D Gingerbread Village single-page web app in `E:\Factory\workspace`.

- Plain HTML, CSS and vanilla JavaScript only. No frameworks, no build step, no npm packages in the app, no external fonts, images or network requests.
- Opening `E:\Factory\workspace\index.html` directly in a browser must work immediately.
- Final file set: `index.html`, `styles.css`, `effects.js`, `decorator.js`, `README.md`.

## File ownership (do not cross these lines)

| Agent | Owns | Must not edit |
| --- | --- | --- |
| Scene & Visuals | `index.html`, `styles.css` | `effects.js`, `decorator.js`, `README.md` |
| Interactive Effects | `effects.js` | `index.html`, `styles.css`, `decorator.js`, `README.md` |
| Decorator & README | `decorator.js`, `README.md` | `index.html`, `styles.css`, `effects.js` |

`index.html` loads the files in this order:

```html
<link rel="stylesheet" href="styles.css">
<link rel="icon" href="data:,">
...
<script src="effects.js" defer></script>
<script src="decorator.js" defer></script>
```

## Required DOM hooks

`index.html` must contain exactly these IDs, classes, attributes and nesting at minimum. Artwork, extra wrappers and decorative markup inside them are free.

```html
<body data-mode="day">
  <header id="topbar" class="topbar">
    <div class="brand">
      <h1 class="village-title">Gingerbread Village</h1>
      <p class="village-subtitle">...</p>
    </div>
    <div id="time-controls" class="time-controls" role="group" aria-label="Time of day">
      <button class="time-btn" type="button" data-mode="day" aria-pressed="true">Day</button>
      <button class="time-btn" type="button" data-mode="twilight" aria-pressed="false">Twilight</button>
      <button class="time-btn" type="button" data-mode="night" aria-pressed="false">Night</button>
    </div>
  </header>

  <main id="scene" class="scene">
    <!-- sky, moon, stars, hills, trees: free-form, aria-hidden="true" -->
    <div id="village" class="village">
      <!-- exactly 4 houses, numbers 1..4 -->
      <div class="house" data-house="1" role="button" tabindex="0"
           aria-pressed="false" aria-label="Light up the first gingerbread house">
        <div class="house-art">...</div>
      </div>
      <!-- ... data-house="2", "3", "4" ... -->
    </div>

    <div id="ground" class="ground">
      <div id="decor-layer" class="decor-layer"></div>
    </div>

    <canvas id="snow-canvas" class="snow-canvas" aria-hidden="true"></canvas>
  </main>

  <div id="decorator-mount"></div>
</body>
```

- Houses are **not** children of `#ground`. They are clickable siblings layered above it.
- Each house contains at least two elements with class `window`. `effects.js` adds/removes `lit` on `.house`; CSS must make `.house.lit .window` clearly warm and glowing versus unlit windows.
- `#snow-canvas` is a fixed, full-viewport canvas with `pointer-events: none`.
- `#decorator-mount` is an empty fixed-position container. `decorator.js` injects the toolbar into it. Scene agent styles the mount and the toolbar classes below.
- Empty space in `#village` must not swallow ground clicks: use `.village { pointer-events: none; }` and `.house { pointer-events: auto; }`.

## Layering / z-index contract

- `.sky`: 0
- `.hills`: 1
- `#ground` / `.decor-layer`: 2
- `#village` / `.house`: 3
- `#snow-canvas`: 6, fixed, `pointer-events: none`
- Effects' sparkle layer (created at runtime): 7, fixed, `pointer-events: none`
- `#topbar`: 20, above the scene, fixed or sticky
- `#decorator-mount`: 21, fixed bottom center, above the scene

## Time-of-day contract

Modes are exactly `day`, `twilight`, `night`.

- `effects.js` handles clicks and keyboard on `.time-btn`: sets `document.body.dataset.mode` to the button's `data-mode`, sets `aria-pressed="true"` on the selected button and `"false"` on the others, then dispatches `window.dispatchEvent(new CustomEvent('gingerbread:mode', { detail: { mode } }))`.
- `styles.css` owns all visual mode changes through `body[data-mode="day"]`, `body[data-mode="twilight"]`, `body[data-mode="night"]` (CSS custom properties plus transitions around 600–900ms).
- Day should feel like a bright winter morning, twilight like a pink/violet sunset, night like deep navy with a glowing moon and stars. The mode change must be smooth, not a hard cut.

## House-light contract

- `effects.js` listens for click and `keydown` (Enter/Space) on every `.house`.
- On each toggle it toggles the `lit` class and updates `aria-pressed` to match; it emits a sparkle burst near the house and/or the activation point.
- Scene agent's CSS makes unlit windows dim/cool and lit windows warm amber with a glow/halo and a subtle interior scene. The difference must be obvious in all three modes.
- Toggling must not navigate, reload, select text or place a decoration.

## Decorator contract

`decorator.js` injects this structure into `#decorator-mount` (class names and IDs are fixed):

```html
<div id="decorator-panel" class="decorator-panel" role="toolbar" aria-label="Village decorator">
  <span class="decorator-label">Decorate:</span>
  <button type="button" class="decor-btn" data-type="snowman" aria-pressed="true" aria-label="Add a snowman">
    <span class="decor-btn-icon" aria-hidden="true">...</span>
    <span class="decor-btn-text">Snowman</span>
  </button>
  <button type="button" class="decor-btn" data-type="tree" aria-pressed="false" aria-label="Add a Christmas tree">...</button>
  <button type="button" class="decor-btn" data-type="candycane" aria-pressed="false" aria-label="Add a candy cane">...</button>
  <span class="decorator-sep" aria-hidden="true"></span>
  <button type="button" id="decor-undo" class="decor-action">Undo</button>
  <button type="button" id="decor-reset" class="decor-action">Reset</button>
  <span id="decor-count" class="decor-count" role="status" aria-live="polite">0 items</span>
</div>
```

Each placed item is a button inside `#decor-layer`:

```html
<button type="button" class="decor-item decor-item--snowman" data-type="snowman"
        style="left: 42%; bottom: 37%;" aria-label="Remove snowman">
  <svg class="decor-item-art" viewBox="0 0 64 88" aria-hidden="true" focusable="false">...</svg>
</button>
```

- Three types: `snowman`, `tree`, `candycane`. Default selected type is `snowman`.
- Clicking empty `#ground` places the selected type at that point, clamped inside the ground. Clicking a placed item removes it.
- Toolbar selection uses `aria-pressed`; the counter text uses singular/plural ("1 item", "2 items").
- Undo reverts the last add **or** remove. Reset clears all. Keep an action stack.
- Cap at 40 placed items; when reached, do not add, and briefly show "40 items max" in `#decor-count` (then restore the count).
- Use inline SVG artwork only. No image files, emoji-only art, or external assets.
- Keyboard: placed items are real buttons, so they can be focused and removed with Enter/Space.
- Placed items must survive day/twilight/night changes.

Scene agent styles these decorator hooks in `styles.css`, including `#decorator-mount`, `.decorator-panel`, `.decorator-label`, `.decor-btn`, `.decor-btn[aria-pressed="true"]`, `.decor-btn-icon`, `.decor-btn-text`, `.decorator-sep`, `.decor-action`, `.decor-count`, `#decor-layer`, `.decor-item`, `.decor-item--snowman/tree/candycane`, `.decor-item-art`, hover/focus states, and a short pop-in animation. A leaving state `.decor-item.is-leaving` with a fade/scale transition is available for removal.

## Effects contract

`effects.js` is a self-contained IIFE that initializes on `DOMContentLoaded` (or immediately if the DOM is already parsed). It must be idempotent and must not throw if a hook is absent.

### Snowfall
- Resize the canvas to its displayed size with device-pixel-ratio support and update on resize.
- 120–220 flakes depending on viewport area; varied size (1.5–4.5 px), opacity and speed.
- Smooth wind drift: slow sine-based horizontal sway plus occasional gust; flakes wrap around edges.
- Pause when `document.hidden`; resume on return. Respect `prefers-reduced-motion` (fewer/slower flakes, still pretty).
- Only canvas drawing, no per-flake DOM nodes for the snow.

### Sparkles
- Create a fixed `#sparkle-layer` (class `sparkle-layer`) appended to `<body>`, `pointer-events: none`, z-index 7.
- Burst of 24–40 warm star/circle particles at the activation point; use Web Animations API or inline styles so it needs no CSS from another agent. Remove particles when done.
- No memory leak: cancel/finish cleanly and cap concurrent particles.

### Time controls
- Wire the three `.time-btn` buttons, set the initial mode to `day` if body has no valid mode, and support left/right arrow keys within the group.
- Make the switcher smooth via the CSS mode variables; do not animate every element manually.

## Error and quality rules

- Zero console errors and zero uncaught exceptions at rest and after clicks.
- No 404s: only reference files that exist in the final folder.
- Use `textContent` (not `innerHTML` with user input); all content is static.
- Guard every `querySelector` that another agent owns (if missing, no-op quietly).
- Respect `prefers-reduced-motion` for non-essential animation.
- Visible `:focus-visible` states for every interactive element.
- Responsive at 1440×900, 1280×800 and 390×844; no horizontal scroll; toolbar wraps instead of overflowing.
- Keep the DOM semantic: one `h1`, buttons for controls, `role="button"` + `tabindex="0"` for houses, canvas hidden from assistive tech.

## Verification

1. Syntax-check JavaScript with `node --check effects.js` and `node --check decorator.js`. HTML/CSS: visual inspection.
2. When `index.html`, `styles.css`, `effects.js` and `decorator.js` all exist, run the shared QA harness from `E:\Factory\workspace`:
   ```powershell
   node .workstream\qa-check.mjs
   ```
   It opens the page in headless Chrome, tests the house toggle, all three modes, decorator add/undo/reset, and reports console errors/exceptions plus screenshots in `.workstream\qa\`.
3. If headless Chrome is unavailable, say so and use another browser check; never claim a pass you did not observe.

## Shared File Space

After final verification, publish each file you own to the workstream space:

```powershell
droid space doc write 3a452da8-9aa0-478d-a2c5-42b9cf0808a9 gingerbread-village/index.html --file E:\Factory\workspace\index.html
```

Use the same pattern for `styles.css`, `effects.js`, `decorator.js`, `README.md`. Only publish files you own. The workspace copies remain the runnable source of truth.
