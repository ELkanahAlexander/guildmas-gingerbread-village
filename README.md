# Gingerbread Village

Gingerbread Village is a cozy, interactive winter scene that runs entirely in the browser. Four hand-drawn gingerbread houses sit in a snowy square under a sky that moves from bright morning through violet twilight to a moonlit night. Snowfall drifts across the scene, house windows glow warm amber when you light them, and a small toolbar lets you decorate the snow with snowmen, Christmas trees and candy canes. Everything is plain HTML, CSS and vanilla JavaScript: no frameworks, no build step, no external fonts, images or network requests. All artwork is inline SVG, and the snowfall is drawn on one canvas.

## Run it

Open `index.html` directly in a browser (double-click it, or drag it into a browser window). No server, install or build step is needed, and the scene works offline.

Keep `index.html`, `styles.css`, `effects.js` and `decorator.js` in the same folder. `README.md` is documentation only. Decorations live in the page session, so a refresh starts with a clean snowfield.

## Controls

| Action | Mouse / touch | Keyboard |
| --- | --- | --- |
| Light a house | Click or tap a house | Tab to a house, then Enter or Space |
| Change time of day | Click Day, Twilight or Night | Tab to the group, then Left / Right arrows (Home / End jump to the ends) |
| Cycle time of day with one key | Not applicable | Press `N` to cycle Day → Twilight → Night → Day |
| Change snow intensity | Click the Snow button to cycle Light → Medium → Heavy | Press `S` anywhere outside a text field to cycle the same way |
| Choose a decoration | Click Snowman, Tree or Candy cane | Tab to the toolbar, then Enter or Space; Left / Right arrows move between toolbar buttons |
| Place a decoration | Click an empty spot on the snowy ground | Not applicable (the ground is not a focusable control) |
| Remove a decoration | Click the placed item | Tab to it, then Enter or Space |
| Undo the last change | Click Undo | Tab to Undo, then Enter or Space |
| Clear the snowfield | Click Reset | Tab to Reset, then Enter or Space (clears items and undo history) |

The `N` and `S` shortcuts ignore key repeats and Ctrl, Alt or Meta combinations, and they never fire while focus is in an input, textarea, select or contenteditable element. The selected decoration type is marked with `aria-pressed` and stays selected until you choose another. A click on a house, a placed decoration or a toolbar control never places a new item.

## Features

- Four distinct gingerbread houses (a cottage, a tall townhouse, an A-frame chalet and a wide bakeshop), each with its own artwork and windows that light independently.
- Three time modes, Day, Twilight and Night, with smooth, roughly 800 to 900 ms color transitions across the sky, hills, ground, houses and toolbar. The `N` shortcut cycles the same modes through the existing time-button path, so `aria-pressed` and the `gingerbread:mode` event stay in sync.
- Three snow intensities, Light, Medium and Heavy (default Medium), set with the top-bar Snow button or the `S` shortcut. Each level scales the canvas flake target (0.55×, 1× and 1.7× of the area-based count), and the change applies immediately without reloading the scene.
- Canvas snowfall with depth, gentle sway, slow wind gusts and edge wrapping. The flake count scales with viewport area (120 to 220 at Medium) and the animation pauses while the tab is hidden.
- Warm sparkle bursts when a house is lit, created as short-lived particles and cleaned up afterwards.
- A decoration tool with three inline-SVG types: a three-snowball snowman with hat, scarf and twig arms, a layered Christmas tree with star, trunk and ornaments, and a red-and-white striped candy cane. Each placed item gets a slight random rotation and scale for a hand-placed feel.
- Up to 40 decorations, a live item counter ("1 item", "N items"), undo for the last add or remove, and reset for the whole snowfield.
- Percentage-based item positions, so decorations stay put when the window resizes or the time of day changes.
- Responsive layout with a toolbar that wraps instead of overflowing on narrow screens.

## File structure

```
E:\Factory\workspace\
|-- index.html        page structure, houses and inline SVG scene artwork
|-- styles.css        scene styling, time-mode variables, toolbar and item styles
|-- effects.js        canvas snowfall, house lights, sparkles, time controls
|-- decorator.js      decoration toolbar, placement, removal, undo/reset, counter
|-- README.md         this document
`-- .workstream\      build contract and headless QA harness (development only)
```

`.workstream` is not needed to run the app.

## Accessibility

- The page has one `h1`, a labelled `main`, and semantic controls throughout.
- Houses expose `role="button"`, `tabindex="0"` and synchronized `aria-pressed` state, and respond to Enter and Space.
- The top-bar time group and Snow button advertise `N` and `S` through `aria-keyshortcuts`. The Snow button has a visible "Snow: Medium" label and an accessible name that includes the current intensity and the shortcut.
- A visually hidden `role="status"` live region (`#atmosphere-status`) politely announces the current lighting mode and snow intensity whenever either changes.
- The decorator toolbar uses `role="toolbar"` with a label, real buttons and `aria-pressed` on the three decoration types. Left and Right arrows move between toolbar buttons.
- Placed decorations are real buttons labelled "Remove snowman", "Remove tree" or "Remove candy cane", so they can be focused and activated from the keyboard.
- The item counter is a `role="status"` region with `aria-live="polite"`; it announces "1 item", "N items" and the temporary "40 items max" notice.
- Focus is handed back to the toolbar when a focused decoration is removed or the snowfield is reset, and Undo is disabled when there is nothing to undo.
- All interactive controls have visible `:focus-visible` outlines.
- Decorative sky, scenery, sparkles, snow canvas and SVG artwork are hidden from assistive technology.
- `prefers-reduced-motion: reduce` shortens CSS animations and transitions, lowers the snowflake count (about 40% of the selected intensity, minimum 48) and calms the sparkle effects. Functionality is unchanged.

## Performance notes

- Snowfall is one full-viewport canvas with no per-flake DOM nodes. The backing store uses the device pixel ratio capped at 2, resizes are coalesced into a single animation frame, and the loop stops on `visibilitychange` and `pagehide`.
- Sparkle particles are capped and removed when their animations finish.
- The decoration layer holds at most 40 lightweight buttons, each with one inline SVG. Undo history is capped at 100 actions, and removal/cap timers are guarded and cleared on reset.
- All visual assets ship in the HTML and JavaScript as inline SVG, gradients, patterns and CSS. There are no image, font or network requests, and the page loads with zero console errors.

## Browser support

Current versions of Chrome, Edge, Firefox and Safari on desktop, plus iOS Safari and Android Chrome. The app relies on CSS custom properties, `clamp()`, flexbox, inline SVG and modern DOM APIs (`classList`, `closest`, `dataset`, `Set`). It does not support Internet Explorer. `backdrop-filter` is progressive enhancement: the toolbar and top bar remain readable where it is unavailable.

## Verification

Checked on Windows with headless Chrome:

- `node --check decorator.js` and `node --check effects.js`: both pass.
- `node .workstream\qa-check.mjs`: `FAIL none`, `CONSOLE ERRORS: none`, `RESULT: PASS`. The harness checks the four houses, house toggle and keyboard activation, sparkle output, all three time modes, the `N` cycle with `aria-pressed` and event checks, `N` guards for Ctrl, Meta, Alt, key repeat and text-entry targets, the `S` and click snow cycles with labels and live status, the canvas flake target at all three intensities, reduced-motion scaling, decorator type selection, placement, removal, undo and reset, and horizontal overflow and top-bar fit at desktop size and 390 x 844. Screenshots are written to `.workstream\qa\desktop-day.png`, `desktop-night.png` and `mobile-day.png`.
- Additional headless Chrome checks: toolbar order and default selection, the 40-item cap with the "40 items max" notice and its restoration, undo of an add, undo restoring the exact type and position, native Enter-key removal, edge clicks clamped fully inside the ground and on screen, decorations surviving mode changes, reset clearing items and history, and house clicks never placing decorations. All passed with no console errors.
- Visual review of the desktop day, desktop night and mobile day screenshots confirmed the toolbar, counter, placed items and the new Snow control render correctly in every mode, with no horizontal overflow at 390 x 844.
