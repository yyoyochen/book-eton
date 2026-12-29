// The boards are rigid. The bound leaves have less mass and follow them with a
// delay, with their free edges curling as the angular velocity changes.
const restingPitch = -10;
const openCover = 174;
const turnedPage = 154;
export const paperSegments = 3;
export const paperLeaves = [
  { depth: 1, lift: .75, springRate: 8.5 },
  { depth: 1, lift: .45, springRate: 6.5 },
  { depth: 1, lift: .20, springRate: 5.0 },
];
export const coverSides = ['front', 'back'] as const;
export type CoverSide = typeof coverSides[number];
const sideSign = { front: -1, back: 1 };
const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

interface Axis { position: number; velocity: number }

// Exact critically damped spring for a stationary target over this time step.
function spring(axis: Axis, target: number, rate: number, dt: number) {
  const offset = axis.position - target;
  const slope = axis.velocity + rate * offset;
  const decay = Math.exp(-rate * dt);
  axis.position = target + (offset + slope * dt) * decay;
  axis.velocity = (axis.velocity - rate * slope * dt) * decay;
  if (Math.abs(axis.position - target) < .04 && Math.abs(axis.velocity) < .4) {
    axis.position = target;
    axis.velocity = 0;
  }
}

export function bookMotion(stage: HTMLElement, model: HTMLElement, frontAngle: number, onTurn: (yaw: number) => void) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const yaw: Axis = { position: frontAngle, velocity: 0 };
  const makeSide = () => ({
    cover: { position: 0, velocity: 0 },
    leaves: paperLeaves.map(() => ({ position: 0, velocity: 0 })),
  });
  const binding = { front: makeSide(), back: makeSide() };
  let pitch = restingPitch;
  let targetPitch = restingPitch;
  let tilt = 0;
  let targetTilt = 0;
  let targetYaw: number | undefined;
  let open: CoverSide | undefined;
  let flipped = false;
  let frame = 0;
  let lastFrame = 0;
  let movingElements: { covers: HTMLElement[]; leaves: HTMLElement[][] } | undefined;
  const previousValues = new WeakMap<HTMLElement, Map<string, number>>();
  let lastTransform = '';
  let drag: { id: number; x: number; y: number; time: number; velocity: number; scale: number } | undefined;

  function render() {
    // Local variables keep each moving sheet's style updates within that sheet.
    if (!movingElements && model.isConnected) {
      movingElements = {
        covers: coverSides.map((side) => model.querySelector<HTMLElement>(`.book-cover-hinge.book-side-${side}`)!),
        leaves: coverSides.map((side) => paperLeaves.map((_, i) =>
          model.querySelector<HTMLElement>(`.book-leaf.book-side-${side}[data-leaf="${i}"]`)!)),
      };
    }
    const spread = (side: CoverSide) => clamp((binding[side].cover.position - 42) / (openCover - 42), 0, 1);
    const front = spread('front');
    const back = spread('back');
    // A transform on the model avoids invalidating inherited custom properties
    // on every strip as the book follows the pointer.
    const transform = `translateX(calc(var(--width) * ${(front - back) * .34})) scale(${1 - Math.max(front, back) * .32}) rotateZ(${-3 + tilt}deg) rotateX(${pitch}deg) rotateY(${yaw.position}deg)`;
    if (transform !== lastTransform) {
      model.style.transform = transform;
      lastTransform = transform;
    }
    function setAngle(target: HTMLElement, property: string, value: number) {
      let values = previousValues.get(target);
      if (!values) { values = new Map(); previousValues.set(target, values); }
      const previous = values.get(property);
      if (previous !== undefined && Math.abs(previous - value) < .02 && value !== 0) return;
      if (previous === value) return;
      target.style.setProperty(property, value + 'deg');
      values.set(property, value);
    }
    for (const [sideIndex, side] of coverSides.entries()) {
      const { cover, leaves } = binding[side];
      const sign = sideSign[side];
      const coverTarget = movingElements?.covers[sideIndex] ?? model;
      setAngle(coverTarget, '--cover-turn-' + side, sign * cover.position);
      for (const [i, leaf] of leaves.entries()) {
        const angle = clamp(leaf.position, 0, Math.max(0, cover.position - 4));
        const curl = clamp(leaf.velocity * .039, -Math.min(9, (cover.position - angle) / paperSegments),
          Math.min(11, angle / paperSegments));
        const target = movingElements?.leaves[sideIndex][i] ?? model;
        setAngle(target, '--leaf-' + side + '-' + i, sign * angle);
        setAngle(target, '--curl-' + side + '-' + i, -sign * curl);
      }
    }
  }

  function tick(now: number) {
    frame = 0;
    const dt = clamp((now - lastFrame) / 1000, .001, .08);
    lastFrame = now;

    let spin = 0;
    if (targetYaw !== undefined) {
      spring(yaw, targetYaw, 9, dt);
      if (yaw.position === targetYaw) targetYaw = undefined;
    } else if (drag) {
      spin = drag.velocity * Math.exp(-Math.max(0, now - drag.time - 24) / 75);
    } else if (yaw.velocity) {
      const decay = Math.exp(-4.8 * dt);
      yaw.position += yaw.velocity * (1 - decay) / 4.8;
      yaw.velocity *= decay;
      spin = yaw.velocity;
      if (Math.abs(spin) < 5) yaw.velocity = 0;
      onTurn(yaw.position);
    }

    // A faster spin flexes the binding and pulls the loose leaves outward.
    // The small difference between leaf springs staggers when they settle.
    const lift = clamp((Math.abs(spin) - 75) * .066, 0, 46);
    const bias = clamp(spin / 5000, -.16, .16);
    let bindingMoving = false;
    for (const side of coverSides) {
      const { cover, leaves } = binding[side];
      const active = open === side;
      const fan = lift * (.78 - sideSign[side] * bias);
      spring(cover, active ? openCover : Math.min(fan, open ? 22 : 46), 11, dt);
      // A turning sheet pulls a little air through the stack. Deeper sheets
      // are held more tightly and respond later than the outer ones.
      const pageWake = active ? clamp(Math.abs(leaves[0].velocity) * .035, 0, 12) : 0;
      leaves.forEach((leaf, i) => {
        const profile = paperLeaves[i];
        const rest = active && i === 0 && flipped ? turnedPage : 0;
        const flutter = (fan + (i > 0 ? pageWake : 0)) * profile.lift;
        spring(leaf, clamp(rest + flutter, 0, Math.max(0, cover.position - 4)), profile.springRate, dt);
      });
      bindingMoving ||= cover.velocity !== 0 || leaves.some((leaf) => leaf.velocity !== 0);
    }

    const pitchGoal = targetPitch - (open ? 7 : 0);
    const leanGoal = targetTilt + clamp(-spin * .023, -12, 12);
    const ease = 1 - Math.exp(-11 * dt);
    pitch += (pitchGoal - pitch) * ease;
    tilt += (leanGoal - tilt) * ease;
    render();

    if ((drag && Math.abs(spin) > 5) || targetYaw !== undefined || yaw.velocity || bindingMoving
      || Math.abs(pitchGoal - pitch) > .08 || Math.abs(leanGoal - tilt) > .08) {
      frame = requestAnimationFrame(tick);
    }
  }

  function wake() {
    if (frame) return;
    lastFrame = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function aim(angle: number) {
    const target = angle + Math.round((yaw.position - angle) / 360) * 360;
    targetPitch = restingPitch;
    targetTilt = 0;
    yaw.velocity = 0;
    if (reduced.matches) {
      yaw.position = target;
      targetYaw = undefined;
      for (const side of coverSides) {
        const { cover, leaves } = binding[side];
        cover.position = open === side ? openCover : 0;
        cover.velocity = 0;
        leaves.forEach((leaf, i) => {
          leaf.position = open === side && flipped && i === 0 ? turnedPage : 0;
          leaf.velocity = 0;
        });
      }
      pitch = restingPitch - (open ? 7 : 0);
      tilt = 0;
      render();
    } else {
      targetYaw = target;
      wake();
    }
  }

  stage.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    stage.setPointerCapture(event.pointerId);
    stage.classList.add('dragging');
    targetYaw = undefined;
    yaw.velocity = 0;
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp,
      velocity: 0, scale: 165 / Math.max(model.offsetWidth, 90),
    };
  });

  stage.addEventListener('pointermove', (event) => {
    if (drag?.id === event.pointerId) {
      const turn = (event.clientX - drag.x) * drag.scale;
      const dt = Math.max(8, event.timeStamp - drag.time);
      const velocity = clamp(turn * 1000 / dt, -1350, 1350);
      drag.velocity += (velocity - drag.velocity) * (1 - Math.exp(-dt / 32));
      drag.x = event.clientX;
      drag.time = event.timeStamp;
      yaw.position += turn;
      if (reduced.matches) render();
      else {
        targetPitch = clamp(restingPitch - (event.clientY - drag.y) * .2, -35, 16);
        wake();
      }
      onTurn(yaw.position);
    } else if (event.pointerType === 'mouse' && !reduced.matches && !drag) {
      const rect = stage.getBoundingClientRect();
      targetPitch = restingPitch - 15 * ((event.clientY - rect.top) / rect.height - .5);
      targetTilt = 12 * ((event.clientX - rect.left) / rect.width - .5);
      wake();
    }
  });

  stage.addEventListener('pointerleave', () => {
    if (drag || reduced.matches) return;
    targetPitch = restingPitch;
    targetTilt = 0;
    wake();
  });

  function release(event: PointerEvent, coast: boolean) {
    if (drag?.id !== event.pointerId) return;
    const stale = Math.max(0, event.timeStamp - drag.time - 30);
    yaw.velocity = coast && !reduced.matches ? drag.velocity * Math.exp(-stale / 55) : 0;
    drag = undefined;
    stage.classList.remove('dragging');
    targetPitch = restingPitch;
    targetTilt = 0;
    if (!reduced.matches) wake();
  }

  stage.addEventListener('pointerup', (event) => release(event, true));
  stage.addEventListener('pointercancel', (event) => release(event, false));
  stage.addEventListener('lostpointercapture', (event) => release(event, false));

  function preferenceChanged() {
    if (reduced.matches) {
      cancelAnimationFrame(frame);
      frame = 0;
      aim(targetYaw ?? yaw.position);
    }
  }
  reduced.addEventListener('change', preferenceChanged);
  render();
  return {
    face(angle: number) { open = undefined; flipped = false; aim(angle); },
    flip(side: CoverSide) {
      const sameSide = open === side;
      open = side;
      flipped = sameSide ? !flipped : true;
      if (!sameSide) aim(side === 'back' ? 186 : 6);
      else if (reduced.matches) aim(yaw.position);
      else wake();
    },
    dispose() {
      cancelAnimationFrame(frame);
      reduced.removeEventListener('change', preferenceChanged);
    },
  };
}
