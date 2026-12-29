import './fonts.css';
import { eton, moods, type Mood } from './eton';
import { acts, type Act } from './eton-motion';
import { base, params, savedDefaults, setParams, happyShapes, spinShapes, contentShapes, type Key } from './eton-params';

type Slider = { key: Key; label: string; min: number; max: number; step: number; unit?: string };
type Group = { title: string; demo: 'flap' | 'look' | 'tile' | 'mood' | 'act' | 'spin'; sliders: Slider[]; shapes?: Key[] };

const groups: Group[] = [
  { title: 'Body', demo: 'mood', sliders: [
    { key: 'bodySize', label: 'Cube size', min: .7, max: 1.5, step: .01, unit: '×' },
    { key: 'bodyCorner', label: 'Corner roundness', min: 0, max: 22, step: .5 },
  ] },
  { title: 'Eyes', demo: 'mood', sliders: [
    { key: 'eyeW', label: 'Eye width', min: 8, max: 40, step: .5 },
    { key: 'eyeH', label: 'Eye height', min: 12, max: 70, step: .5 },
    { key: 'eyeGap', label: 'Space between', min: 0, max: 40, step: .5 },
    { key: 'eyeY', label: 'Eye height on face', min: 0, max: 50, step: .5 },
    { key: 'eyeRound', label: 'Eye roundness', min: 0, max: 1, step: .01 },
    { key: 'eyeStroke', label: 'Curved eye weight', min: 3, max: 14, step: .5 },
    { key: 'barStroke', label: 'Bar eye weight', min: 3, max: 16, step: .5 },
  ], shapes: ['happyStyle', 'spinStyle', 'contentStyle'] },
  { title: 'Wings', demo: 'flap', sliders: [
    { key: 'wingRestSpan', label: 'Resting length', min: .4, max: 1.3, step: .01, unit: '×' },
    { key: 'wingRestBody', label: 'Resting chubbiness', min: .8, max: 2.2, step: .01, unit: '×' },
    { key: 'wingSpan', label: 'Flap length', min: .4, max: 1.3, step: .01, unit: '×' },
    { key: 'wingBody', label: 'Flap chubbiness', min: .8, max: 2.2, step: .01, unit: '×' },
    { key: 'wingSwing', label: 'Swing distance', min: .3, max: 1.8, step: .01, unit: '×' },
    { key: 'wingFlapMs', label: 'Flap time', min: 300, max: 2000, step: 10, unit: 'ms' },
    { key: 'wingFarScale', label: 'Left wing: size', min: .4, max: 1.2, step: .01, unit: '×' },
    { key: 'wingFarOutX', label: 'Left wing: shift out sideways', min: 0, max: 40, step: .5 },
    { key: 'wingFarOutUp', label: 'Left wing: shift out up', min: -10, max: 40, step: .5 },
    { key: 'wingNearScale', label: 'Wing scale in flap', min: .3, max: 1.4, step: .01, unit: '×' },
    { key: 'wingNearLift', label: 'Right wing: tilt up', min: -10, max: 60, step: .5, unit: '°' },
    { key: 'wingFarLift', label: 'Left wing: tilt up', min: -10, max: 60, step: .5, unit: '°' },
    { key: 'wingNearTurn', label: 'Right wing: flat rotation', min: -90, max: 90, step: .5, unit: '°' },
    { key: 'wingFarTurn', label: 'Left wing: flat rotation', min: -90, max: 90, step: .5, unit: '°' },
    { key: 'wingPivotX', label: 'Tilt pivot: across', min: 20, max: 90, step: .5 },
    { key: 'wingPivotY', label: 'Tilt pivot: height', min: 30, max: 95, step: .5 },
    { key: 'wingHingeRise', label: 'Raise', min: -10, max: 30, step: .5 },
    { key: 'wingStroke', label: 'Outline', min: 0, max: 4, step: .05 },
  ] },
  { title: 'Motion', demo: 'act', sliders: [
    { key: 'actSpeed', label: 'Act speed', min: .4, max: 2.5, step: .05, unit: '×' },
    { key: 'spinMs', label: 'Spin time', min: 300, max: 2000, step: 10, unit: 'ms' },
    { key: 'spinWingFlare', label: 'Wing flare in spin', min: 0, max: 40, step: .5, unit: '°' },
    { key: 'spinDizzyAfter', label: 'X X eyes from spin number', min: 2, max: 10, step: 1 },
  ] },
  { title: 'Scroll look', demo: 'look', sliders: [
    { key: 'lookDrop', label: 'Eyes drop', min: 0, max: 30, step: .5 },
    { key: 'lookSide', label: 'Eyes drift sideways', min: 0, max: 14, step: .5 },
    { key: 'lookTilt', label: 'Head tilt', min: 0, max: 16, step: .5, unit: '°' },
    { key: 'lookLean', label: 'Lean forward', min: 0, max: 8, step: .1 },
    { key: 'lookInMs', label: 'Look-down time', min: 40, max: 600, step: 10, unit: 'ms' },
    { key: 'lookOutMs', label: 'Return time', min: 100, max: 2500, step: 10, unit: 'ms' },
    { key: 'lookHoldMs', label: 'Hold after scroll', min: 0, max: 2000, step: 10, unit: 'ms' },
  ] },
  { title: 'Tile resize reaction', demo: 'tile', sliders: [
    { key: 'microWide', label: 'Eyes widen', min: 1, max: 1.9, step: .01, unit: '×' },
    { key: 'microSquint', label: 'Eyes squint', min: .1, max: 1, step: .01, unit: '×' },
    { key: 'microMs', label: 'Reaction time', min: 150, max: 1600, step: 10, unit: 'ms' },
  ] },
];
const shapeNames: Record<string, string[]> = {
  happyStyle: happyShapes.map(s => s.name), spinStyle: spinShapes.map(s => s.name), contentStyle: contentShapes.map(s => s.name),
};
const shapeLabels: Record<string, string> = { happyStyle: 'Happy eyes (reverse U)', spinStyle: 'Spin eyes (> <)', contentStyle: 'Content eyes (nuzzle)' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const slot = $('slot'), stage = $('stage'), message = $('message'), status = $('status');
// Bump the version when the app's defaults change, so old browser-stored edits do not hide them.
const storeKey = 'eton.editor.params.v18';
localStorage.removeItem('eton.editor.params.v5');
localStorage.removeItem('eton.editor.params');
localStorage.removeItem('eton.editor.params.v2');
localStorage.removeItem('eton.editor.params.v3');
localStorage.removeItem('eton.editor.params.v4');
try { setParams(JSON.parse(localStorage.getItem(storeKey) ?? '{}')); } catch { /* ignore */ }

type Friend = ReturnType<typeof eton>;
let friend: Friend | undefined;
let mood: Mood = 'Neutral', size = 220, idle = false, looping = false;
const keys = Object.keys(base) as Key[];
const changed = (k: Key) => params[k] !== savedDefaults[k];

function mount() {
  friend?.destroy();
  slot.replaceChildren();
  slot.style.setProperty('--eton-size', size + 'px');
  friend = eton(slot, () => 0, () => false, () => {}, () => !idle);
  friend.show(mood, 0);
  localStorage.setItem(storeKey, JSON.stringify(params));
  const n = keys.filter(changed).length;
  status.textContent = n ? n + ' setting' + (n > 1 ? 's' : '') + ' differ from the app\'s defaults' : 'Matches the app\'s defaults';
  document.querySelectorAll<HTMLElement>('.row[data-key]').forEach(r => r.classList.toggle('changed', changed(r.dataset.key as Key)));
}
let queued = 0;
const remount = () => { cancelAnimationFrame(queued); queued = requestAnimationFrame(mount); };

function demo(kind: Group['demo']) {
  if (!friend) return;
  if (kind === 'flap') friend.flap();
  else if (kind === 'look') { friend.look(true, 1); setTimeout(() => friend?.look(false), params.lookHoldMs + 600); }
  else if (kind === 'tile') friend.micro('wide');
  else if (kind === 'act') friend.perform('Flutter hop', 'Surprised');
  else if (kind === 'spin') friend.show('Playful', 900);
  else friend.show(mood, 0);
}

// controls
const controls = $('controls');
for (const g of groups) {
  const box = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = g.title;
  const reset = document.createElement('button');
  reset.textContent = 'Reset';
  reset.onclick = () => {
    const names = [...g.sliders.map(s => s.key), ...(g.shapes ?? [])];
    setParams(Object.fromEntries(names.map(k => [k, savedDefaults[k]])));
    box.querySelectorAll<HTMLElement>('.row[data-key]').forEach(syncRow);
    mount();
    demo(g.demo);
  };
  legend.append(reset);
  box.append(legend);
  for (const s of g.sliders) box.append(sliderRow(s, g));
  for (const k of g.shapes ?? []) box.append(shapeRow(k));
  controls.append(box);
}
function sliderRow(s: Slider, g: Group) {
  const row = document.createElement('div');
  row.className = 'row';
  row.dataset.key = s.key;
  const decimals = s.step < .1 ? 2 : s.step < 1 ? 1 : 0;
  row.innerHTML = `<label for="c-${s.key}">${s.label}</label><input id="c-${s.key}" type="range" min="${s.min}" max="${s.max}" step="${s.step}"><output></output>`;
  const input = row.querySelector('input')!, out = row.querySelector('output')!;
  (row as any).sync = () => { input.value = String(params[s.key]); out.textContent = (+params[s.key]).toFixed(decimals) + (s.unit ?? ''); };
  input.oninput = () => { setParams({ [s.key]: +input.value }); (row as any).sync(); remount(); };
  input.onchange = () => demo(g.demo);
  (row as any).sync();
  return row;
}
function shapeRow(k: Key) {
  const row = document.createElement('div');
  row.className = 'row';
  row.dataset.key = k;
  row.innerHTML = `<label for="c-${k}">${shapeLabels[k]}</label><select id="c-${k}">${shapeNames[k].map((n, i) => `<option value="${i}">${i + 1} · ${n}</option>`).join('')}</select>`;
  const select = row.querySelector('select')!;
  (row as any).sync = () => { select.value = String(params[k]); };
  select.onchange = () => { setParams({ [k]: +select.value }); mood = k === 'happyStyle' ? 'Happy' : k === 'contentStyle' ? 'Content' : 'Playful'; mount(); markMood(); };
  (row as any).sync();
  return row;
}
function syncRow(r: HTMLElement) { (r as any).sync?.(); }

// stage buttons
function chip(parent: HTMLElement, text: string, onclick: () => void, pressed?: boolean) {
  const b = document.createElement('button');
  b.textContent = text;
  b.type = 'button';
  if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
  b.onclick = onclick;
  parent.append(b);
  return b;
}
const display = $('display');
display.append(Object.assign(document.createElement('label'), { textContent: 'Background' }));
const bgs = ['sky', 'paper', 'dark'].map(name => chip(display, name, () => {
  stage.dataset.bg = name;
  // The app's dark theme adds a thin light edge to Eton so the dark cube stays visible.
  if (name === 'dark') stage.dataset.theme = 'dark'; else delete stage.dataset.theme;
  bgs.forEach(b => b.setAttribute('aria-pressed', String(b.textContent === name)));
}, name === 'sky'));
display.append(Object.assign(document.createElement('label'), { textContent: '  Size' }));
const sizes = [[84, 'App size 84'], [160, '160'], [220, '220'], [300, '300']].map(([px, text]) => chip(display, String(text), () => {
  size = +px; mount(); sizes.forEach(b => b.setAttribute('aria-pressed', String(b.textContent === text)));
}, px === 220));
const idleBox = chip(display, 'Let him idle', () => { idle = !idle; idleBox.setAttribute('aria-pressed', String(idle)); mount(); }, false);

const actBar = $('acts');
actBar.append(Object.assign(document.createElement('label'), { textContent: 'Acts' }));
const expression: Record<Act, Mood> = { 'Look around': 'Curious', 'Flutter hop': 'Surprised', 'Nuzzle': 'Content', 'Nod off': 'Sleepy' };
for (const act of acts) chip(actBar, act, () => friend?.perform(act, expression[act]));
const moodBar = $('moods');
moodBar.append(Object.assign(document.createElement('label'), { textContent: 'Moods' }));
const moodButtons = moods.map(m => chip(moodBar, m, () => { mood = m; friend?.show(m, 0); markMood(); }, m === mood));
function markMood() { moodButtons.forEach(b => b.setAttribute('aria-pressed', String(b.textContent === mood))); }
const motionBar = $('motions');
motionBar.append(Object.assign(document.createElement('label'), { textContent: 'Motion' }));
chip(motionBar, 'Flap wings', () => friend?.flap());
chip(motionBar, 'Spin', () => friend?.spin(1));
chip(motionBar, 'Spin until X X', async () => { for (let i = 0; i < params.spinDizzyAfter; i++) { friend?.spin(i % 2 ? -1 : 1); await new Promise(r => setTimeout(r, params.spinMs * .9)); } });
chip(motionBar, 'Scroll down', () => { friend?.look(true, 1); setTimeout(() => friend?.look(false), params.lookHoldMs + 500); });
chip(motionBar, 'Scroll up', () => { friend?.look(true, -1); setTimeout(() => friend?.look(false), params.lookHoldMs + 500); });
chip(motionBar, 'Tiles bigger', () => friend?.micro('wide'));
chip(motionBar, 'Tiles smaller', () => friend?.micro('squint'));
// What each real gesture does in the app. Play runs the same code a finger would.
const gestureList = $('gestures');
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const gestures: [string, string, (() => void | Promise<void>) | undefined][] = [
  ['1 tap', 'Flaps his wings', () => { friend?.resetTaps(); friend?.tap(); }],
  ['2 taps', 'Flutter hop', async () => { friend?.resetTaps(); friend?.tap(); await wait(350); friend?.tap(); }],
  ['3 or more taps', 'Pinched face', async () => { friend?.resetTaps(); for (let i = 0; i < 3; i++) { friend?.tap(); await wait(250); } }],
  ['Tap while asleep', 'Wakes up Curious and flaps', async () => { friend?.perform('Nod off', 'Sleepy'); await wait(3300); friend?.resetTaps(); friend?.tap(); }],
  ['First pet (stroke)', 'Nuzzle, Content face', () => { friend?.resetTaps(); friend?.pet(1); }],
  ['Later pets', 'Nuzzle, Happy face, eyes keep their shape', async () => { friend?.resetTaps(); friend?.pet(1); await wait(2000); friend?.pet(-1); }],
  ['Fast swipe', 'Spin with > < eyes', () => friend?.spin(1)],
  ['Swipes in a row', 'X X eyes from spin ' + params.spinDizzyAfter, async () => { for (let i = 0; i < params.spinDizzyAfter; i++) { friend?.spin(i % 2 ? -1 : 1); await wait(params.spinMs * .9); } }],
  ['Scroll library', 'Looks down at the books, leans with the scroll', () => { friend?.look(true, 1); setTimeout(() => friend?.look(false), params.lookHoldMs + 500); }],
  ['Pinch tiles bigger', 'Eyes widen', () => friend?.micro('wide')],
  ['Pinch tiles smaller', 'Eyes squint', () => friend?.micro('squint')],
  ['Idle 4 to 10 s', 'Blink, curious tilt, or a flap', undefined],
  ['No touch for 60 s', 'Nods off', () => friend?.perform('Nod off', 'Sleepy')],
];
for (const [name, does, play] of gestures) {
  const row = document.createElement('div');
  row.className = 'g';
  row.innerHTML = '<b></b><span></span>';
  row.querySelector('b')!.textContent = name;
  row.querySelector('span')!.textContent = does;
  if (play) chip(row, 'Play', () => { void play(); }); else row.append(document.createElement('i'));
  gestureList.append(row);
}
const loopButton = chip(motionBar, 'Loop everything', () => {
  looping = !looping;
  loopButton.setAttribute('aria-pressed', String(looping));
  if (looping) runLoop();
}, false);
async function runLoop() {
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  while (looping) {
    for (const act of acts) { if (!looping) return; friend?.perform(act, expression[act]); await wait(2800); }
    for (const m of moods) { if (!looping) return; mood = m; friend?.show(m, 0); markMood(); await wait(900); }
    if (looping) { friend?.show('Neutral', 0); friend?.flap(); await wait(1200); friend?.look(true, 1); await wait(1100); friend?.look(false); await wait(1400); }
    if (looping) { friend?.micro('wide'); await wait(900); friend?.micro('squint'); await wait(900); }
  }
}

// settings in and out
const fromBase = () => Object.fromEntries(keys.filter(k => params[k] !== base[k]).map(k => [k, params[k]]));
const everything = () => Object.fromEntries(keys.map(k => [k, params[k]]));
$('copy').onclick = async () => {
  await navigator.clipboard?.writeText(JSON.stringify(everything(), null, 2));
  message.textContent = 'Copied all ' + keys.length + ' settings.';
};
const area = $<HTMLTextAreaElement>('json');
$('import').onclick = () => {
  if (area.style.display !== 'block') { area.style.display = 'block'; area.focus(); return; }
  try {
    const values = JSON.parse(area.value);
    setParams(Object.fromEntries(Object.entries(values).filter(([k, v]) => k in base && typeof v === 'number')));
    document.querySelectorAll<HTMLElement>('.row[data-key]').forEach(syncRow);
    mount();
    area.style.display = 'none';
    message.textContent = 'Settings loaded.';
  } catch { message.textContent = 'That is not valid settings JSON.'; }
};
$('reset').onclick = () => {
  setParams(savedDefaults);
  document.querySelectorAll<HTMLElement>('.row[data-key]').forEach(syncRow);
  mount();
  message.textContent = 'Back to the app\'s defaults.';
};
$('save').onclick = async () => {
  const res = await fetch('/__eton/save', { method: 'POST', body: JSON.stringify(fromBase()) });
  message.textContent = res.ok
    ? 'Saved to src/eton-defaults.json. The app uses these after its next build. Nothing is committed or pushed.'
    : 'Could not save (the dev server must be running).';
  if (res.ok) sessionStorage.setItem('eton.editor.message', message.textContent!); // the dev server reloads the page after a save
};
mount();
message.textContent = sessionStorage.getItem('eton.editor.message') ?? '';
sessionStorage.removeItem('eton.editor.message');
