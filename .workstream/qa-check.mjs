// Headless QA harness for Gingerbread Village.
// Usage: node .workstream/qa-check.mjs
// Requires only Node 18+ (uses global fetch/WebSocket) and a local Chrome or Edge.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = 'E:\\Factory\\workspace';
const APP = path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, '.workstream', 'qa');
const PORT = 9333;
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const failures = [];
const advisories = [];
const consoleErrors = [];
const requests = new Map();

function expect(condition, label, detail = '') {
  if (!condition) failures.push(detail ? `${label}: ${detail}` : label);
}

if (!existsSync(APP)) {
  console.error(`Missing ${APP}. The scene agent must create it before QA can run.`);
  process.exit(2);
}

const chromePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!chromePath) {
  console.error('Chrome or Edge was not found. Set CHROME_PATH and retry.');
  process.exit(2);
}

await mkdir(OUT, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), 'gbv-chrome-'));
const chrome = spawn(
  chromePath,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--metrics-recording-only',
    '--mute-audio',
    '--remote-allow-origins=*',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1440,900',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);

let chromeStderr = '';
chrome.stderr?.on('data', (chunk) => {
  chromeStderr += chunk.toString();
  if (chromeStderr.length > 8000) chromeStderr = chromeStderr.slice(-8000);
});

let ws;
let messageId = 0;
const pending = new Map();
const eventWaiters = new Map();
const screenshots = [];

function send(method, params = {}, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const id = ++messageId;
    pending.set(id, { resolve, reject });
    try {
      ws.send(JSON.stringify({ id, method, params }));
    } catch (error) {
      pending.delete(id);
      reject(error);
      return;
    }
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }
    }, timeout);
  });
}

function waitForEvent(method, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const waiters = eventWaiters.get(method) ?? [];
    const timer = setTimeout(() => {
      const current = eventWaiters.get(method) ?? [];
      const index = current.indexOf(wrapped);
      if (index >= 0) current.splice(index, 1);
      reject(new Error(`Timed out waiting for ${method}`));
    }, timeout);
    const wrapped = (params) => {
      clearTimeout(timer);
      resolve(params);
    };
    waiters.push(wrapped);
    eventWaiters.set(method, waiters);
  });
}

function recordConsoleError(label, text, extra = '') {
  const message = `${label}: ${text}${extra ? ` (${extra})` : ''}`;
  if (!consoleErrors.includes(message)) consoleErrors.push(message);
}

async function evaluate(expression) {
  const response = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  });
  if (response.exceptionDetails) {
    const description =
      response.exceptionDetails.exception?.description ?? response.exceptionDetails.text;
    throw new Error(`Page evaluation failed: ${description}`);
  }
  return response.result?.value;
}

async function click(selector) {
  return evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { clicked: false };
    el.click();
    return { clicked: true };
  })()`);
}

async function groundClick(xRatio, yRatio) {
  return evaluate(`(() => {
    const ground = document.querySelector('#ground');
    if (!ground) return { clicked: false };
    const rect = ground.getBoundingClientRect();
    const clientX = rect.left + rect.width * ${xRatio};
    const clientY = rect.top + rect.height * ${yRatio};
    ground.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX,
      clientY,
    }));
    return { clicked: true, clientX, clientY, width: rect.width, height: rect.height };
  })()`);
}

async function screenshot(name) {
  const shot = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: false,
  });
  const file = path.join(OUT, name);
  await writeFile(file, Buffer.from(shot.data, 'base64'));
  screenshots.push(file);
  return file;
}

async function waitForReady() {
  for (let attempt = 0; attempt < 48; attempt += 1) {
    try {
      const ready = await evaluate(
        `Boolean(document.querySelector('#decorator-panel') &&
          document.querySelectorAll('.house').length === 4 &&
          document.querySelector('#snow-canvas'))`,
      );
      if (ready) return true;
    } catch {
      // The execution context can be torn down while navigating; retry.
    }
    await sleep(250);
  }
  return false;
}

async function main() {
  const versionUrl = `http://127.0.0.1:${PORT}/json/version`;
  let version;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(versionUrl);
      if (response.ok) {
        version = await response.json();
        break;
      }
    } catch {
      // Chrome is still starting.
    }
    await sleep(250);
  }
  if (!version) {
    throw new Error(`Headless Chrome did not expose CDP on port ${PORT}. ${chromeStderr}`);
  }

  const targetsResponse = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  const targets = await targetsResponse.json();
  const pageTarget = targets.find((target) => target.type === 'page');
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error('No page target was available from headless Chrome.');
  }

  ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out connecting to CDP')), 10000);
    ws.addEventListener('open', () => {
      clearTimeout(timer);
      resolve();
    });
    ws.addEventListener('error', (event) => {
      clearTimeout(timer);
      reject(new Error(`CDP socket error: ${event.message ?? 'unknown'}`));
    });
  });

  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
      return;
    }
    if (!message.method) return;

    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails;
      recordConsoleError(
        'Uncaught exception',
        details.exception?.description ?? details.text ?? 'unknown exception',
        details.url ?? '',
      );
    }

    if (message.method === 'Runtime.consoleAPICalled') {
      const type = message.params.type;
      if (type === 'error' || type === 'assert') {
        const text = (message.params.args ?? [])
          .map((arg) => arg.value ?? arg.description ?? arg.type)
          .join(' ');
        recordConsoleError(`console.${type}`, text);
      }
    }

    if (message.method === 'Log.entryAdded') {
      const entry = message.params.entry;
      if (entry.level === 'error') {
        recordConsoleError(`log error`, entry.text, entry.url ?? '');
      }
    }

    if (message.method === 'Network.requestWillBeSent') {
      requests.set(message.params.requestId, message.params.request?.url ?? '');
    }

    if (message.method === 'Network.loadingFailed') {
      const url = requests.get(message.params.requestId) ?? '';
      const errorText = message.params.errorText ?? '';
      if (errorText !== 'net::ERR_ABORTED' && !/favicon\.ico$/i.test(url)) {
        recordConsoleError('network failure', `${errorText} ${url}`.trim());
      }
    }

    const waiters = eventWaiters.get(message.method);
    if (waiters && waiters.length > 0) {
      const waiter = waiters.shift();
      if (waiters.length === 0) eventWaiters.delete(message.method);
      waiter(message.params);
    }
  });

  await Promise.all([
    send('Page.enable'),
    send('Runtime.enable'),
    send('Log.enable'),
    send('Network.enable'),
  ]);

  const loaded = waitForEvent('Page.loadEventFired', 20000);
  await send('Page.navigate', { url: pathToFileURL(APP).href });
  await loaded;
  await sleep(900);

  const ready = await waitForReady();
  expect(ready, 'App did not finish initializing', 'missing houses, snow canvas or decorator panel');

  const hooks = await evaluate(`(() => {
    const q = (selector) => document.querySelector(selector);
    const houses = [...document.querySelectorAll('.house')];
    return {
      title: document.title,
      heading: q('h1')?.textContent?.trim() ?? null,
      houseCount: houses.length,
      houseNumbers: houses.map((house) => house.dataset.house ?? null),
      windowsPerHouse: houses.map((house) => house.querySelectorAll('.window').length),
      timeButtons: [...document.querySelectorAll('.time-btn')].map((button) => button.dataset.mode ?? null),
      initialMode: document.body.dataset.mode ?? null,
      decoratorPanel: Boolean(q('#decorator-panel')),
      decoratorTypes: [...document.querySelectorAll('.decor-btn')].map((button) => button.dataset.type ?? null),
      decoratorCount: q('#decor-count')?.textContent?.trim() ?? null,
      snowCanvas: Boolean(q('#snow-canvas')),
      snowCanvasSize: q('#snow-canvas')
        ? { width: q('#snow-canvas').width, height: q('#snow-canvas').height }
        : null,
      snowToggle: q('#snow-toggle')
        ? {
            intensity: q('#snow-toggle').dataset.intensity ?? null,
            label: q('#snow-toggle .snow-toggle-label')?.textContent?.trim() ?? null,
            ariaLabel: q('#snow-toggle').getAttribute('aria-label'),
            keyshortcuts: q('#snow-toggle').getAttribute('aria-keyshortcuts'),
            inTopbar: Boolean(q('#topbar #snow-toggle')),
          }
        : null,
      atmosphereStatus: q('#atmosphere-status')
        ? {
            role: q('#atmosphere-status').getAttribute('role'),
            live: q('#atmosphere-status').getAttribute('aria-live'),
            atomic: q('#atmosphere-status').getAttribute('aria-atomic'),
            hiddenClass: q('#atmosphere-status').classList.contains('visually-hidden'),
            text: q('#atmosphere-status').textContent.trim(),
          }
        : null,
      ground: Boolean(q('#ground')),
      decorLayer: Boolean(q('#decor-layer')),
      decorMount: Boolean(q('#decorator-mount')),
      stylesheetCount: document.styleSheets.length,
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    };
  })()`);

  expect(hooks.houseCount === 4, 'Expected exactly 4 houses', `got ${hooks.houseCount}`);
  expect(
    JSON.stringify(hooks.houseNumbers) === JSON.stringify(['1', '2', '3', '4']),
    'House data-house values must be 1,2,3,4',
    JSON.stringify(hooks.houseNumbers),
  );
  expect(
    hooks.windowsPerHouse.every((count) => count >= 2),
    'Each house needs at least two .window elements',
    JSON.stringify(hooks.windowsPerHouse),
  );
  expect(
    JSON.stringify(hooks.timeButtons) === JSON.stringify(['day', 'twilight', 'night']),
    'Time buttons must be day, twilight, night',
    JSON.stringify(hooks.timeButtons),
  );
  expect(hooks.initialMode === 'day', 'Initial body[data-mode] should be day', hooks.initialMode ?? 'missing');
  expect(hooks.decoratorPanel, 'Decorator panel was not injected');
  expect(
    JSON.stringify(hooks.decoratorTypes) === JSON.stringify(['snowman', 'tree', 'candycane']),
    'Decorator buttons must be snowman, tree, candycane',
    JSON.stringify(hooks.decoratorTypes),
  );
  expect(hooks.snowCanvas, 'Snow canvas is missing');
  expect(
    Boolean(hooks.snowCanvasSize && hooks.snowCanvasSize.width > 0 && hooks.snowCanvasSize.height > 0),
    'Snow canvas has no backing size',
    JSON.stringify(hooks.snowCanvasSize),
  );
  expect(hooks.ground, 'Ground layer is missing');
  expect(hooks.decorLayer, 'Decor layer is missing');
  expect(hooks.stylesheetCount >= 1, 'No stylesheet loaded');
  expect(hooks.overflowX <= 1, 'Page overflows horizontally at 1440×900', `${hooks.overflowX}px`);
  expect(Boolean(hooks.snowToggle), 'Snow intensity control #snow-toggle is missing');
  expect(hooks.snowToggle?.inTopbar === true, 'Snow control must sit in the top bar');
  expect(
    hooks.snowToggle?.intensity === 'medium',
    'Snow intensity should default to medium',
    hooks.snowToggle?.intensity ?? 'missing',
  );
  expect(
    hooks.snowToggle?.label === 'Snow: Medium',
    'Snow control should show "Snow: Medium"',
    hooks.snowToggle?.label ?? 'missing',
  );
  expect(
    /Snow intensity: Medium/.test(hooks.snowToggle?.ariaLabel ?? ''),
    'Snow control accessible name should include the intensity',
    hooks.snowToggle?.ariaLabel ?? 'missing',
  );
  expect(
    hooks.snowToggle?.keyshortcuts === 'S',
    'Snow control should advertise aria-keyshortcuts="S"',
    hooks.snowToggle?.keyshortcuts ?? 'missing',
  );
  expect(
    hooks.atmosphereStatus?.role === 'status' && hooks.atmosphereStatus?.live === 'polite',
    'Atmosphere live region must be role="status" with aria-live="polite"',
    JSON.stringify(hooks.atmosphereStatus),
  );
  expect(
    hooks.atmosphereStatus?.hiddenClass === true,
    'Atmosphere live region must be visually hidden',
    JSON.stringify(hooks.atmosphereStatus),
  );
  expect(
    /Lighting mode: Day\. Snow intensity: Medium\./.test(hooks.atmosphereStatus?.text ?? ''),
    'Initial atmosphere status should describe lighting and snow',
    hooks.atmosphereStatus?.text ?? 'missing',
  );

  // --- House toggle + sparkle burst ---
  const houseAfterOn = await evaluate(`(() => {
    const house = document.querySelector('.house[data-house="1"]');
    if (!house) return null;
    house.click();
    return { lit: house.classList.contains('lit'), pressed: house.getAttribute('aria-pressed') };
  })()`);
  await sleep(120);
  const sparkleState = await evaluate(`(() => ({
    layer: Boolean(document.querySelector('#sparkle-layer')),
    particles: document.querySelector('#sparkle-layer')?.childElementCount ?? 0
  }))()`);
  expect(houseAfterOn?.lit === true, 'Clicking a house must add .lit');
  expect(houseAfterOn?.pressed === 'true', 'Clicking a house must set aria-pressed="true"');
  expect(sparkleState.layer, 'Sparkle layer was not created');
  expect(sparkleState.particles > 0, 'Clicking a house did not emit sparkle particles');

  const houseAfterOff = await evaluate(`(() => {
    const house = document.querySelector('.house[data-house="1"]');
    house.click();
    return { lit: house.classList.contains('lit'), pressed: house.getAttribute('aria-pressed') };
  })()`);
  expect(houseAfterOff?.lit === false, 'Second click must remove .lit');
  expect(houseAfterOff?.pressed === 'false', 'Second click must set aria-pressed="false"');

  const keyboardToggle = await evaluate(`(() => {
    const house = document.querySelector('.house[data-house="2"]');
    if (!house) return null;
    house.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const afterEnter = { lit: house.classList.contains('lit'), pressed: house.getAttribute('aria-pressed') };
    house.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    return { afterEnter, afterSecond: { lit: house.classList.contains('lit'), pressed: house.getAttribute('aria-pressed') } };
  })()`);
  expect(keyboardToggle?.afterEnter?.lit === true, 'Enter on a focused house must toggle it on');
  expect(keyboardToggle?.afterSecond?.lit === false, 'Second Enter must toggle the house off');

  // --- Time-of-day switcher ---
  const modes = [];
  for (const mode of ['day', 'twilight', 'night']) {
    const clicked = await click(`.time-btn[data-mode="${mode}"]`);
    expect(clicked?.clicked === true, `Time button ${mode} is missing`);
    await sleep(1000);
    modes.push(
      await evaluate(`(() => {
        const selected = [...document.querySelectorAll('.time-btn')]
          .filter((button) => button.getAttribute('aria-pressed') === 'true');
        const scene = document.querySelector('#scene');
        const sky = document.querySelector('.sky');
        return {
          mode: document.body.dataset.mode ?? null,
          selectedModes: selected.map((button) => button.dataset.mode),
          sceneBackground: scene ? getComputedStyle(scene).backgroundImage : null,
          sceneColor: scene ? getComputedStyle(scene).backgroundColor : null,
          skyBackground: sky ? getComputedStyle(sky).backgroundImage : null,
          skyColor: sky ? getComputedStyle(sky).backgroundColor : null,
          moonOpacity: document.querySelector('.moon') ? getComputedStyle(document.querySelector('.moon')).opacity : null,
        };
      })()`),
    );
  }
  for (const modeState of modes) {
    expect(modeState.mode === modeState.selectedModes[0], `Mode ${modeState.mode} is not selected consistently`);
    expect(modeState.selectedModes.length === 1, `Exactly one time button should be pressed in ${modeState.mode}`);
  }
  expect(
    new Set(modes.map((state) => state.mode)).size === 3,
    'The three time buttons did not yield three distinct modes',
    JSON.stringify(modes.map((state) => state.mode)),
  );
  const visualSignatures = new Set(
    modes.map((state) => `${state.sceneBackground}|${state.sceneColor}|${state.skyBackground}|${state.skyColor}`),
  );
  if (visualSignatures.size < 2) {
    advisories.push('Time modes changed the data attribute but computed scene/sky backgrounds looked identical.');
  }

  // --- Lighting shortcut (N) ---
  await click('.time-btn[data-mode="day"]');
  await sleep(900);
  const nCycle = await evaluate(`(() => {
    const snapshot = () => ({
      mode: document.body.dataset.mode ?? null,
      pressed: [...document.querySelectorAll('.time-btn')]
        .filter((button) => button.getAttribute('aria-pressed') === 'true')
        .map((button) => button.dataset.mode),
      status: document.querySelector('#atmosphere-status')?.textContent?.trim() ?? null,
    });
    const events = [];
    const listener = (event) => events.push(event.detail?.mode ?? null);
    window.addEventListener('gingerbread:mode', listener);
    const press = () => {
      const event = new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true });
      const notCanceled = document.body.dispatchEvent(event);
      return { defaultPrevented: event.defaultPrevented, notCanceled };
    };
    const steps = [snapshot()];
    const pressed = [];
    for (let index = 0; index < 3; index += 1) {
      pressed.push(press());
      steps.push(snapshot());
    }
    window.removeEventListener('gingerbread:mode', listener);
    return { steps, events, pressed };
  })()`);
  const nModes = nCycle.steps.map((step) => step.mode);
  expect(
    JSON.stringify(nModes) === JSON.stringify(['day', 'twilight', 'night', 'day']),
    'N should cycle Day -> Twilight -> Night -> Day',
    JSON.stringify(nModes),
  );
  expect(
    JSON.stringify(nCycle.events) === JSON.stringify(['twilight', 'night', 'day']),
    'N should dispatch gingerbread:mode for each new mode',
    JSON.stringify(nCycle.events),
  );
  expect(
    nCycle.steps.every((step) => step.pressed.length === 1 && step.pressed[0] === step.mode),
    'N must keep exactly one time button aria-pressed in sync',
    JSON.stringify(nCycle.steps.map((step) => step.pressed)),
  );
  expect(
    nCycle.pressed.every((press) => press.defaultPrevented && !press.notCanceled),
    'N should prevent the default action when it handles the key',
    JSON.stringify(nCycle.pressed),
  );
  expect(
    /Lighting mode: Twilight\. Snow intensity: Medium\./.test(nCycle.steps[1].status ?? ''),
    'Live status should announce the new lighting mode',
    nCycle.steps[1].status ?? 'missing',
  );
  expect(
    /Lighting mode: Day\. Snow intensity: Medium\./.test(nCycle.steps[3].status ?? ''),
    'Live status should return to Day after a full N cycle',
    nCycle.steps[3].status ?? 'missing',
  );

  // --- N guards: modifiers, key repeat and text-entry targets ---
  const nGuards = await evaluate(`(() => {
    const start = document.body.dataset.mode ?? null;
    const press = (options = {}, target = document.body) => {
      const event = new KeyboardEvent('keydown', Object.assign({ key: 'n', bubbles: true, cancelable: true }, options));
      target.dispatchEvent(event);
      return { mode: document.body.dataset.mode ?? null, prevented: event.defaultPrevented };
    };
    const results = {
      ctrl: press({ ctrlKey: true }),
      meta: press({ metaKey: true }),
      alt: press({ altKey: true }),
      repeat: press({ repeat: true }),
    };
    for (const tag of ['input', 'textarea', 'select']) {
      const element = document.createElement(tag);
      if (tag === 'select') element.appendChild(document.createElement('option'));
      document.body.appendChild(element);
      element.focus();
      results[tag] = press({}, element);
      element.remove();
    }
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    editable.tabIndex = 0;
    document.body.appendChild(editable);
    editable.focus();
    results.contenteditable = press({}, editable);
    editable.remove();
    results.end = document.body.dataset.mode ?? null;
    return { start, results };
  })()`);
  const guardLabels = ['ctrl', 'meta', 'alt', 'repeat', 'input', 'textarea', 'select', 'contenteditable'];
  expect(
    nGuards.start === 'day' && nGuards.results.end === 'day',
    'N guard tests should start and end in Day',
    `${nGuards.start} -> ${nGuards.results.end}`,
  );
  for (const guard of guardLabels) {
    expect(
      nGuards.results[guard]?.mode === 'day' && nGuards.results[guard]?.prevented === false,
      `N must be ignored for ${guard}`,
      JSON.stringify(nGuards.results[guard]),
    );
  }

  // --- Snow intensity shortcut (S), label, live status and canvas density ---
  const sCycle = await evaluate(`(() => {
    const button = document.querySelector('#snow-toggle');
    const canvas = document.querySelector('#snow-canvas');
    const snapshot = () => ({
      intensity: button?.dataset.intensity ?? null,
      label: document.querySelector('#snow-toggle-label')?.textContent?.trim() ?? null,
      ariaLabel: button?.getAttribute('aria-label') ?? null,
      canvasIntensity: canvas?.dataset.intensity ?? null,
      flakes: Number(canvas?.dataset.flakes ?? NaN),
      status: document.querySelector('#atmosphere-status')?.textContent?.trim() ?? null,
    });
    const press = (options = {}, target = document.body) => {
      const event = new KeyboardEvent('keydown', Object.assign({ key: 's', bubbles: true, cancelable: true }, options));
      target.dispatchEvent(event);
      return { prevented: event.defaultPrevented };
    };
    const steps = [snapshot()];
    const pressed = [];
    for (let index = 0; index < 3; index += 1) {
      pressed.push(press());
      steps.push(snapshot());
    }
    const guardedStart = snapshot();
    const guard = press({ ctrlKey: true });
    const afterGuard = snapshot();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    const inputGuard = press({}, input);
    input.remove();
    const afterInputGuard = snapshot();
    return { steps, pressed, guardedStart, guard, afterGuard, inputGuard, afterInputGuard };
  })()`);
  const sIntensities = sCycle.steps.map((step) => step.intensity);
  expect(
    JSON.stringify(sIntensities) === JSON.stringify(['medium', 'heavy', 'light', 'medium']),
    'S should cycle Medium -> Heavy -> Light -> Medium',
    JSON.stringify(sIntensities),
  );
  expect(
    sCycle.pressed.every((press) => press.prevented === true),
    'S should prevent the default action when it handles the key',
    JSON.stringify(sCycle.pressed),
  );
  expect(
    sCycle.steps.every((step) => step.canvasIntensity === step.intensity),
    'Canvas intensity must follow the snow control',
    JSON.stringify(sCycle.steps.map((step) => [step.intensity, step.canvasIntensity])),
  );
  expect(
    sCycle.steps[1].label === 'Snow: Heavy' && /Snow intensity: Heavy/.test(sCycle.steps[1].ariaLabel ?? ''),
    'Snow label and accessible name must update to Heavy',
    `${sCycle.steps[1].label} | ${sCycle.steps[1].ariaLabel}`,
  );
  expect(
    /Snow intensity: Heavy\./.test(sCycle.steps[1].status ?? '') && /Lighting mode: Day\./.test(sCycle.steps[1].status ?? ''),
    'Live status should announce the new snow intensity with the lighting mode',
    sCycle.steps[1].status ?? 'missing',
  );
  expect(
    sCycle.afterGuard.intensity === 'medium' && sCycle.afterInputGuard.intensity === 'medium',
    'S must ignore Ctrl and text-input targets',
    JSON.stringify({ afterGuard: sCycle.afterGuard.intensity, afterInputGuard: sCycle.afterInputGuard.intensity }),
  );

  const mediumFlakes = sCycle.steps[0].flakes;
  const heavyFlakes = sCycle.steps[1].flakes;
  const lightFlakes = sCycle.steps[2].flakes;
  expect(
    Number.isFinite(mediumFlakes) && mediumFlakes > 0 && heavyFlakes > mediumFlakes && lightFlakes < mediumFlakes,
    'Snow intensity must change the canvas flake target count',
    JSON.stringify({ mediumFlakes, heavyFlakes, lightFlakes }),
  );
  expect(
    Math.abs(heavyFlakes / mediumFlakes - 1.7) < 0.03,
    'Heavy snow should target about 1.7x the medium flake count',
    `${heavyFlakes} / ${mediumFlakes}`,
  );
  expect(
    Math.abs(lightFlakes / mediumFlakes - 0.55) < 0.03,
    'Light snow should target about 0.55x the medium flake count',
    `${lightFlakes} / ${mediumFlakes}`,
  );

  // --- Snow button click cycle ---
  const snowClicks = await evaluate(`(() => {
    const button = document.querySelector('#snow-toggle');
    const snapshot = () => ({
      intensity: button?.dataset.intensity ?? null,
      label: document.querySelector('#snow-toggle-label')?.textContent?.trim() ?? null,
    });
    const steps = [snapshot()];
    for (let index = 0; index < 3; index += 1) {
      button.click();
      steps.push(snapshot());
    }
    return steps;
  })()`);
  expect(
    JSON.stringify(snowClicks.map((step) => step.intensity)) ===
      JSON.stringify(['medium', 'heavy', 'light', 'medium']),
    'Clicking the snow button should cycle Medium -> Heavy -> Light -> Medium',
    JSON.stringify(snowClicks.map((step) => step.intensity)),
  );
  expect(
    snowClicks.every((step) => step.label === `Snow: ${step.intensity[0].toUpperCase()}${step.intensity.slice(1)}`),
    'Visible snow label must match the intensity after each click',
    JSON.stringify(snowClicks.map((step) => step.label)),
  );

  // --- Decorator: select, place, remove, undo, reset ---
  await click('.time-btn[data-mode="day"]');
  await sleep(900);
  const decorator = {};
  decorator.treeSelected = await evaluate(`(() => {
    const button = document.querySelector('.decor-btn[data-type="tree"]');
    if (!button) return null;
    button.click();
    return { pressed: button.getAttribute('aria-pressed') };
  })()`);
  decorator.firstPlace = await groundClick(0.3, 0.55);
  await sleep(120);
  decorator.afterFirst = await evaluate(`(() => ({
    items: document.querySelectorAll('#decor-layer .decor-item').length,
    count: document.querySelector('#decor-count')?.textContent?.trim() ?? null,
    firstType: document.querySelector('#decor-layer .decor-item')?.dataset.type ?? null
  }))()`);
  expect(decorator.treeSelected?.pressed === 'true', 'Selecting the tree tool must set aria-pressed="true"');
  expect(decorator.firstPlace?.clicked === true, 'Ground click was not dispatched');
  expect(decorator.afterFirst.items === 1, 'Clicking the ground should place one decoration', String(decorator.afterFirst.items));
  expect(decorator.afterFirst.firstType === 'tree', 'The placed item should be a tree', decorator.afterFirst.firstType ?? 'none');
  expect(/1 item(?!s)/.test(decorator.afterFirst.count ?? ''), 'Counter should read "1 item"', decorator.afterFirst.count ?? 'missing');

  await evaluate(`document.querySelector('.decor-btn[data-type="snowman"]')?.click()`);
  await groundClick(0.62, 0.5);
  await sleep(120);
  decorator.afterSecond = await evaluate(`(() => ({
    items: document.querySelectorAll('#decor-layer .decor-item').length,
    types: [...document.querySelectorAll('#decor-layer .decor-item')].map((item) => item.dataset.type)
  }))()`);
  expect(decorator.afterSecond.items === 2, 'A second decoration should be placed', String(decorator.afterSecond.items));

  const removed = await evaluate(`(() => {
    const item = document.querySelectorAll('#decor-layer .decor-item')[0];
    if (!item) return null;
    item.click();
    return { clicked: true };
  })()`);
  await sleep(120);
  decorator.afterRemove = await evaluate(`(() => ({
    items: document.querySelectorAll('#decor-layer .decor-item').length,
    count: document.querySelector('#decor-count')?.textContent?.trim() ?? null
  }))()`);
  expect(removed?.clicked === true, 'Placed item could not be clicked');
  expect(decorator.afterRemove.items === 1, 'Clicking a placed item should remove it', String(decorator.afterRemove.items));

  await click('#decor-undo');
  await sleep(120);
  decorator.afterUndoRemove = await evaluate(
    `document.querySelectorAll('#decor-layer .decor-item').length`,
  );
  expect(decorator.afterUndoRemove === 2, 'Undo should restore a removed decoration', String(decorator.afterUndoRemove));

  await click('#decor-reset');
  await sleep(120);
  decorator.afterReset = await evaluate(`(() => ({
    items: document.querySelectorAll('#decor-layer .decor-item').length,
    count: document.querySelector('#decor-count')?.textContent?.trim() ?? null
  }))()`);
  expect(decorator.afterReset.items === 0, 'Reset should clear all decorations', String(decorator.afterReset.items));
  expect(/0 items/.test(decorator.afterReset.count ?? ''), 'Counter should return to "0 items"', decorator.afterReset.count ?? 'missing');

  // --- Visual evidence ---
  await click('.time-btn[data-mode="day"]');
  await sleep(1000);
  await evaluate(`(() => {
    [1, 2, 4].forEach((number) => {
      const house = document.querySelector('.house[data-house="' + number + '"]');
      if (house && !house.classList.contains('lit')) house.click();
    });
    const snowman = document.querySelector('.decor-btn[data-type="snowman"]');
    snowman?.click();
  })()`);
  await groundClick(0.18, 0.62);
  await groundClick(0.52, 0.58);
  await groundClick(0.8, 0.64);
  await sleep(300);
  const desktopDay = await screenshot('desktop-day.png');

  await click('.time-btn[data-mode="night"]');
  await sleep(1100);
  const desktopNight = await screenshot('desktop-night.png');

  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await click('.time-btn[data-mode="day"]');
  await sleep(1000);
  const mobileLayout = await evaluate(`(() => {
    const topbar = document.querySelector('#topbar');
    const snow = document.querySelector('#snow-toggle');
    const snowRect = snow ? snow.getBoundingClientRect() : null;
    return {
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      toolbarRight: document.querySelector('#decorator-panel')
        ? document.querySelector('#decorator-panel').getBoundingClientRect().right
        : null,
      topbarOverflow: topbar ? Math.max(0, topbar.scrollWidth - topbar.clientWidth) : null,
      snowToggle: snowRect
        ? {
            left: snowRect.left,
            right: snowRect.right,
            top: snowRect.top,
            bottom: snowRect.bottom,
            width: snowRect.width,
            height: snowRect.height,
            label: document.querySelector('#snow-toggle-label')?.textContent?.trim() ?? null,
          }
        : null,
    };
  })()`);
  const mobileDay = await screenshot('mobile-day.png');
  expect(mobileLayout.overflowX <= 1, 'Page overflows horizontally at 390×844', `${mobileLayout.overflowX}px`);
  expect(Boolean(mobileLayout.snowToggle), 'Snow control is missing at 390×844');
  expect(
    mobileLayout.snowToggle &&
      mobileLayout.snowToggle.width > 0 &&
      mobileLayout.snowToggle.height > 0 &&
      mobileLayout.snowToggle.left >= 0 &&
      mobileLayout.snowToggle.right <= mobileLayout.viewport.width + 0.5,
    'Snow control must stay fully inside the 390×844 viewport',
    JSON.stringify(mobileLayout.snowToggle),
  );
  expect(
    mobileLayout.topbarOverflow !== null && mobileLayout.topbarOverflow <= 1,
    'Top bar content overflows at 390×844',
    `${mobileLayout.topbarOverflow}px`,
  );

  await send('Emulation.clearDeviceMetricsOverride');
  await sleep(300);

  // --- Reduced motion: the intensity factor still applies ---
  await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  const reducedLoad = waitForEvent('Page.loadEventFired', 20000);
  await send('Page.reload', { ignoreCache: false });
  await reducedLoad;
  await sleep(900);
  const reducedReady = await waitForReady();
  expect(reducedReady, 'App did not finish initializing under prefers-reduced-motion');
  const reducedSnow = await evaluate(`(() => ({
    matches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    intensity: document.querySelector('#snow-toggle')?.dataset.intensity ?? null,
    flakes: Number(document.querySelector('#snow-canvas')?.dataset.flakes ?? NaN),
  }))()`);
  const reducedHeavy = await evaluate(`(() => {
    const button = document.querySelector('#snow-toggle');
    button.click();
    return {
      intensity: button?.dataset.intensity ?? null,
      flakes: Number(document.querySelector('#snow-canvas')?.dataset.flakes ?? NaN),
    };
  })()`);
  expect(reducedSnow.matches === true, 'Reduced-motion emulation did not take effect');
  expect(
    reducedSnow.flakes >= 48 && reducedSnow.flakes < mediumFlakes,
    'Reduced motion should lower the medium flake count while keeping the minimum 48',
    JSON.stringify({ reduced: reducedSnow.flakes, normal: mediumFlakes }),
  );
  expect(
    reducedHeavy.intensity === 'heavy' &&
      reducedHeavy.flakes > reducedSnow.flakes &&
      Math.abs(reducedHeavy.flakes / reducedSnow.flakes - 1.7) < 0.03,
    'Heavy snow should still scale the reduced-motion flake count by about 1.7x',
    JSON.stringify({ medium: reducedSnow.flakes, heavy: reducedHeavy.flakes }),
  );

  const report = {
    ok: failures.length === 0 && consoleErrors.length === 0,
    app: APP,
    chrome: chromePath,
    failures,
    advisories,
    consoleErrors,
    checks: {
      hooks,
      houseToggle: { on: houseAfterOn, off: houseAfterOff, sparkles: sparkleState, keyboard: keyboardToggle },
      modes,
      keyboardShortcuts: { lighting: nCycle, guards: nGuards, snow: sCycle, snowClicks },
      snowDensity: { mediumFlakes, heavyFlakes, lightFlakes },
      reducedMotion: { snow: reducedSnow, heavy: reducedHeavy },
      decorator,
      mobileLayout,
    },
    screenshots: { desktopDay, desktopNight, mobileDay },
  };
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));

  return report;
}

let report;
try {
  report = await main();
} catch (error) {
  report = {
    ok: false,
    app: APP,
    failures: [...failures, `Harness error: ${error.message}`],
    advisories,
    consoleErrors,
    screenshots,
  };
  console.error(`QA harness error: ${error.stack ?? error.message}`);
} finally {
  try {
    if (ws && ws.readyState === WebSocket.OPEN) ws.close();
  } catch {
    // Ignore socket close errors.
  }
  try {
    if (chrome.exitCode === null) {
      spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
    }
  } catch {
    // Ignore process cleanup errors.
  }
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      await rm(profile, { recursive: true, force: true });
      break;
    } catch {
      await sleep(250);
    }
  }
}

console.log('Gingerbread Village QA');
console.log(`App: ${APP}`);
if (report.failures.length === 0) console.log('FAIL none');
else {
  console.log(`FAIL (${report.failures.length})`);
  for (const failure of report.failures) console.log(`  - ${failure}`);
}
console.log(report.consoleErrors.length === 0 ? 'CONSOLE ERRORS: none' : `CONSOLE ERRORS (${report.consoleErrors.length})`);
for (const error of report.consoleErrors) console.log(`  - ${error}`);
if (report.advisories?.length) {
  console.log('Advisories:');
  for (const advisory of report.advisories) console.log(`  - ${advisory}`);
}
if (report.screenshots?.length) {
  console.log('Screenshots:');
  for (const shot of report.screenshots) console.log(`  - ${shot}`);
}
console.log(report.ok ? 'RESULT: PASS' : 'RESULT: FAIL');
process.exitCode = report.ok ? 0 : 1;
