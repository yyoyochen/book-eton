import { gesture, turntable } from './eton-spin';
import { stage, type Act } from './eton-motion';
import { wingMotion } from './eton-wing';
import { params, happyShapes, spinShapes, contentShapes, type Shape } from './eton-params';
import './eton.css';


const faces = {
  Neutral: ['M19 27v16 M45 27v16', 0],
  Curious: ['M11.9 24.5v16 M37.9 24.5v16', 12],
  Happy: ['M12 41l7-12.5 7 12.5 M39 41l7-12.5 7 12.5', 25],
  Content: ['M12 37q7 9 14 0 M39 37q7 9 14 0', -14],
  Sleepy: ['M13 43h12 M40 43h12', -26],
  Surprised: ['M19 21v23 M46 21v23', 30],
  Pinched: ['M18 27v14 M39 37l12-5', 16],
  Shy: ['M10 40v6 M40 40v6', -18],
  Playful: ['M13 27l10 9-10 7 M53 27l-10 9 10 7', 22],
  Dizzy: ['M13 25l13 16 M26 25l-13 16 M40 25l13 16 M53 25l-13 16', 0],
} as const;
export type Mood = keyof typeof faces;
export const moods = Object.keys(faces) as Mood[];

export function eton(host: HTMLElement, level: () => number, chinese: () => boolean,
  touch = () => {}, quiet = () => false) {
  const button = document.createElement('button');
  button.className = 'eton';
  const eyeX = 45.5 - params.eyeGap / 2 - params.eyeW, eyeX2 = 45.5 + params.eyeGap / 2;
  const rx = params.eyeRound * Math.min(params.eyeW, params.eyeH) / 2;
  for (const [name, value] of Object.entries({ drop: params.lookDrop + 'px', lean: params.lookLean + 'px',
    'look-in': params.lookInMs + 'ms', 'look-out': params.lookOutMs + 'ms', 'body-out': params.lookOutMs * 1.18 + 'ms' }))
    button.style.setProperty('--' + name, value);
  button.type = 'button';
  button.ariaLabel = 'Eton';
  button.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">
    <g class="body"><g transform="translate(50 50) scale(${params.bodySize}) translate(-50 -50)">
      <path class="far-wing" fill="white" stroke="#1a1a18" stroke-width="1.5" stroke-linejoin="round" paint-order="stroke"/>
      <polygon points="50,18 77.7,34 77.7,66 50,82 22.3,66 22.3,34" fill="#1a1a18" stroke="#1a1a18" stroke-width="${params.bodyCorner}" stroke-linejoin="round"/>
      <g class="wing-side"><g class="feather"><path fill="#fff" stroke="#1a1a18" stroke-linejoin="round" paint-order="stroke" /></g></g>
      <g class="face" transform="matrix(.277,.16,0,.32,22.3,34)" fill="white">
        <g class="eyes">
          <g class="resting"><rect x="${eyeX}" y="${params.eyeY}" width="${params.eyeW}" height="${params.eyeH}" rx="${rx}"/>
            <rect x="${eyeX2}" y="${params.eyeY}" width="${params.eyeW}" height="${params.eyeH}" rx="${rx}"/></g>
          <path transform="translate(-9 -14) scale(1.68 1.6)" fill="none" stroke="white" stroke-linecap="round"/>
        </g>
      </g>
      <g transform="translate(24 61)"><g class="snot"><path class="snot-skin" d="M0 0C-3 -1 -4 -2 -4 -5C-3 -11 -7 -16 -12 -16C-17 -16 -20 -12 -20 -8C-20 -3 -16 0 -11 0C-7 0 -3 .5 0 0Z"/><ellipse class="snot-blob" cx="-11" cy="-7.5" rx="5" ry="4"/><circle class="snot-shine" cx="-14.5" cy="-12" r="1.5"/></g></g>
    </g></g></svg>`;
  const motion = stage(button.querySelector("svg")!);
  const eyes = button.querySelector('.eyes path')!;
  const wing = button.querySelector<SVGElement>('.feather')!;
  host.append(button);
  const ticks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ticks.setAttribute('viewBox', '0 0 92 100');
  ticks.setAttribute('class', 'eton-sort-ticks');
  ticks.setAttribute('aria-hidden', 'true');
  ticks.innerHTML = '<path d="M14 78l-6 3 M20 83l-3 5 M78 78l6 3 M72 83l3 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
  button.append(ticks);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const beats = wingMotion(wing.querySelector('path')!, button.querySelector('.far-wing')!);
  const spin = turntable(button.querySelector('svg')!);
  function flap() {
    spin.reset();
    if (!reduced.matches) beats.play();
  }
  let expression = 0;
  // Nod off morphs the two open eye bars into the exact closed "_" capsules that the
  // Sleepy face draws, frame by frame, so the landing matches size, place and round ends.
  let closing = 0;
  const restingRects = () => [...button.querySelectorAll<SVGRectElement>('.resting rect')];
  const openEyes = restingRects().map(r => ({
    x: +r.getAttribute('x')!, y: +r.getAttribute('y')!, w: +r.getAttribute('width')!,
    h: +r.getAttribute('height')!, rx: +r.getAttribute('rx')!,
  }));
  function clearClosing() {
    if (closing) cancelAnimationFrame(closing);
    closing = 0;
    restingRects().forEach((r, i) => {
      const o = openEyes[i];
      r.setAttribute('x', String(o.x)); r.setAttribute('y', String(o.y));
      r.setAttribute('width', String(o.w)); r.setAttribute('height', String(o.h));
      r.setAttribute('rx', String(o.rx)); r.setAttribute('ry', String(o.rx));
    });
  }
  // The closed eyes as capsules, from the Sleepy path (x1..x2 at height y, drawn with this stroke).
  function sleepyCapsules(): typeof openEyes {
    const weight = params.eyeStroke;
    return [[13, 25], [40, 52]].map(([x1, x2]) => ({
      x: 1.68*x1 - 9 - weight*.84, y: 1.6*43 - 14 - weight*.8,
      w: 1.68*(x2-x1) + weight*1.68, h: weight*1.6, rx: weight*.84,
    }));
  }
  let rest = 0, idle = 0, last = Date.now(), asleep = false;
  let taps = 0, pets = 0, previous = 0;
  // The eye drawing for a mood; Happy and Playful (the spin face) can use a chosen shape.
  function setEyes(mood: Mood) {
    let d: string = faces[mood][0], fill = false;
    let weight = ({ Surprised: 14, Shy: 9, Pinched: params.barStroke - 3 } as Partial<Record<Mood, number>>)[mood] ?? (d.includes('v') ? params.barStroke : params.eyeStroke);
    const shape: Shape | undefined = mood === 'Happy' ? happyShapes[params.happyStyle] : mood === 'Playful' ? spinShapes[params.spinStyle] : mood === 'Content' ? contentShapes[params.contentStyle] : undefined;
    if (shape) { d = shape.d; fill = !!shape.fill; weight = shape.weight ?? params.eyeStroke; }
    eyes.setAttribute('d', mood === 'Neutral' ? '' : d);
    eyes.setAttribute('stroke-width', String(weight));
    eyes.setAttribute('fill', fill ? 'white' : 'none');
    eyes.setAttribute('stroke-linejoin', 'round');
  }
  let landing = 0, landingLines: Animation | undefined;
  function show(mood: Mood, duration = 1200, shift = 0) {
    // Any new face (a third tap, a spin) cancels the hop's landing lines before they pop.
    clearTimeout(landing);
    landingLines?.cancel();
    clearTimeout(rest);
    clearTimeout(expression);
    clearClosing();
    motion.cancel();
    beats.reset();
    spin.reset();
    asleep = mood === 'Sleepy';
    const angle = faces[mood][1];
    setEyes(mood);
    wing.style.transform = 'rotate(' + angle / 10 + 'deg)';
    button.dataset.mood = mood;
    if (!reduced.matches) {
      const tilt = { Neutral:0, Curious:-9, Happy:0, Content:7, Sleepy:8, Surprised:0, Pinched:-12, Shy:-9, Playful:14, Dizzy:0 }[mood];
      // Curious tilts exactly like the start of Look around: a small shift and -9deg about the body's pivot.
      button.style.transformOrigin = mood === 'Curious' ? '50% 64%' : '';
      button.style.transform = 'translateX(' + (shift + (mood === 'Curious' ? -2 : 0)) + 'px) ' + (mood === 'Curious' ? 'translateY(1px) ' : '') + 'rotate(' + tilt + 'deg)';
    }
    if (duration) rest = window.setTimeout(() => show('Neutral', 0), duration);
  }
  function perform(act: Act, mood: Mood, shift = 0) {
    last = Date.now();
    // Nodding off starts with open eyes; they droop shut partway through.
    show((act === 'Nod off' || act === 'Look around') && !reduced.matches ? 'Neutral' : mood, 0, shift);
    button.style.transform = shift && !reduced.matches ? 'translateX('+shift+'px)' : '';
    const duration = reduced.matches ? 1200 : motion.play(act);
    if (act === 'Nod off' && !reduced.matches) {
      asleep = true;
      const target = sleepyCapsules();
      // How far the eyes have closed over time. A small bob partway: they droop, lift a little, then close.
      const track: [number, number][] = [[0,0],[.1,.1],[.2,.3],[.28,.12],[.5,.5],[.8,.86],[1,1]];
      const progress = (t: number) => {
        const k = track.findIndex(p => p[0] >= t);
        if (k <= 0) return 0;
        const [t0, v0] = track[k-1], [t1, v1] = track[k];
        const f = (1 - Math.cos(Math.PI * (t - t0) / (t1 - t0))) / 2;
        return v0 + (v1 - v0) * f;
      };
      const span = duration * .66, start = performance.now();
      const rects = restingRects();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / span), p = progress(t);
        rects.forEach((r, i) => {
          const o = openEyes[i], g = target[i];
          const mix = (a: number, b: number) => String(a + (b - a) * p);
          r.setAttribute('x', mix(o.x, g.x)); r.setAttribute('y', mix(o.y, g.y));
          r.setAttribute('width', mix(o.w, g.w)); r.setAttribute('height', mix(o.h, g.h));
          r.setAttribute('rx', mix(o.rx, g.rx)); r.setAttribute('ry', mix(o.rx, g.h / 2));
        });
        if (t < 1) { closing = requestAnimationFrame(step); return; }
        closing = 0;
        // The capsules now sit exactly where the Sleepy bars are, so swap in one frame.
        setEyes('Sleepy');
        button.dataset.mood = 'Sleepy';
        wing.style.transform = 'rotate(' + faces.Sleepy[1] / 10 + 'deg)';
        clearClosing();
      };
      closing = requestAnimationFrame(step);
    }
    if (act === 'Flutter hop') {
      flap();
      // The same comic lines as the sort pull, popping out when he lands (78% into the hop).
      if (!reduced.matches) landing = window.setTimeout(() => {
        landingLines = ticks.animate(
          [{opacity:0,transform:'scale(.55)'},{opacity:1,transform:'scale(1)',offset:.25},{opacity:0,transform:'scale(1.25)'}],
          {duration:420});
      }, duration * .78);
    }
    if (act !== 'Nod off') rest = window.setTimeout(() => show('Neutral',0), duration);
  }
  function wander(direction: number) {
    return direction * Math.min(20, Math.max(0, (host.clientWidth - button.offsetWidth)/2 - 4));
  }
  function schedule() {
    idle = window.setTimeout(() => {
      if (!host.isConnected) return;
      if (!document.hidden && !quiet() && !asleep && Date.now()-last > 3000) {
        if (Date.now()-last > 60000) perform('Nod off','Sleepy');
        else if (Math.random() < .12) flap();
        else if (Math.random() < .32) show('Curious', 1400, wander(Math.random()<.5?-1:1));
        else if (!reduced.matches) button.querySelector('.eyes')!.animate({transform:['none','scaleY(.08)','none']},{duration:170});
      }
      schedule();
    }, 4000 + Math.random()*6000);
  }
  function react(pet: boolean, direction = 0) {
    const now = Date.now();
    last = now;
    touch();
    if (now-previous > 1600) taps = pets = 0;
    previous = now;
    if (asleep && !pet) { show('Curious'); flap(); return; }
    if (pet) {
      taps = 0;
      pets++;
      perform('Nuzzle', pets === 1 ? 'Content' : level()===3 ? 'Playful':'Happy', wander(direction * (level() ? .65 : .2)));
    } else {
      pets = 0;
      taps++;
      // 1 tap: flap the wings. 2 taps: flutter hop. 3 or more: pinched face.
      if (taps === 1) flap();
      else if (taps === 2) perform('Flutter hop','Surprised');
      else show('Pinched', 900);
    }
  }
  // Spins start with > < eyes. Keep spinning and he gets dizzy: X X.
  let spinStreak = 0, lastSpin = 0;
  // The face for the first spins is Playful (> <); the demo video asks for Content instead.
  function doSpin(direction: number, face: Mood = 'Playful') {
    const now = Date.now();
    spinStreak = now - lastSpin < 1800 ? spinStreak + 1 : 1;
    lastSpin = last = now;
    taps = pets = 0;
    const dizzy = params.spinDizzyAfter;
    // Spins before the dizzy one show > <; the dizzy spin and every later one in the streak show X X from the start.
    show(spinStreak >= dizzy ? 'Dizzy' : face, params.spinMs + (spinStreak >= dizzy ? 1100 : 150));
    button.style.transform = '';
    if (!reduced.matches) spin.play(direction || 1);
  }
  let start: PointerEvent | undefined;
  let reach = 0;
  button.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    start = e;
    reach = 0;
    button.setPointerCapture(e.pointerId);
  };
  button.onpointermove = e => {
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX-start.clientX, dy = e.clientY-start.clientY;
    if (gesture(dx,dy,e.timeStamp-start.timeStamp) === 'scroll') start = undefined;
    else if (Math.abs(dx)>Math.abs(reach)) reach = dx;
  };
  button.onpointercancel = () => { start = undefined; taps = pets = 0; };
  button.onpointerup = e => {
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX-start.clientX;
    const kind = gesture(dx,e.clientY-start.clientY,e.timeStamp-start.timeStamp);
    start = undefined;
    if (kind === 'scroll') return;
    if (kind === 'spin') {
      touch();
      doSpin(Math.sign(dx));
    } else {
      // A back-and-forth pet can finish where it started.
      react(kind === 'pet' || Math.abs(reach)>=10, Math.sign(dx || reach));
    }
  };
  button.onclick = e => { if (!e.detail) react(false); };
  function activity() {
    last = Date.now();
    if (asleep) show('Neutral',0);
  }
  show('Neutral',0);
  schedule();
  function stopMotion() {
    clearTimeout(expression);
    clearClosing();
    motion.cancel();
    beats.reset();
    spin.reset();
  }
  reduced.addEventListener('change',stopMotion);
  // Eyes drop toward the books while the page scrolls.
  // dir: 1 scrolling down, -1 up. Eyes drift and the head tilts to that side, curious.
  function look(down: boolean, dir = 1) {
    button.style.setProperty('--gx', (dir > 0 ? -params.lookSide : params.lookSide) + 'px');
    button.style.setProperty('--tilt', (dir > 0 ? -params.lookTilt : params.lookTilt) + 'deg');
    button.classList.toggle('looking-down', down && !reduced.matches && !asleep);
  }
  // Micro expressions: eyes widen when tiles get bigger, squint when they shrink.
  function micro(kind: 'wide' | 'squint') {
    if (reduced.matches || asleep) return;
    const frames = kind === 'wide'
      ? ['none',`scale(${params.microWide},${params.microWide + .05})`,`scale(${params.microWide},${params.microWide + .05})`,'none']
      : ['none',`scale(1.08,${params.microSquint})`,`scale(1.08,${params.microSquint})`,'none'];
    button.querySelector('.eyes')!.animate(frames.map((transform,i) => ({transform,offset:[0,.25,.65,1][i]})),
      {duration: params.microMs, easing:'ease-out'});
  }
  // tap, pet and resetTaps run the same code a finger does, so the editor can replay each gesture.
  return {show,activity,flap,perform,look,micro,spin:doSpin,tap:() => react(false),pet:(direction = 1) => react(true,direction),resetTaps() { taps = pets = 0; previous = 0; },destroy() { reduced.removeEventListener('change',stopMotion); stopMotion(); clearTimeout(rest); clearTimeout(idle); button.remove(); }};
}
