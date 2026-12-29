// Every number the Eton editor can change. `base` is the shipped look; the
// editor's "Save as app defaults" writes the differences to eton-defaults.json.
import saved from './eton-defaults.json';

export const base = {
  // body
  bodySize: 1.13,      // cube scale
  bodyCorner: 10,      // roundness of the cube corners (outline weight)
  // resting eyes
  eyeW: 27, eyeH: 48, eyeGap: 17, eyeY: 18, eyeRound: 1,
  eyeStroke: 8,        // weight of curved / angled eyes
  barStroke: 16,       // weight of the straight bar eyes some moods use
  happyStyle: 0, spinStyle: 0, contentStyle: 0,
  // wings
  // resting wing = the logo; the flap shape blends in only while flapping
  wingRestSpan: 1.04, wingRestBody: 1.2,
  wingSpan: .78, wingBody: 1.42, wingSwing: 1, wingFlapMs: 960, wingNearScale: 1, wingFarScale: .88, wingFarOutX: 14, wingFarOutUp: 8, wingNearLength: 1, wingNearWidth: 1.3, wingHingeRise: 6, wingNearLift: 0, wingNearTurn: 0, wingFarTurn: 0, wingPivotX: 50, wingPivotY: 66, wingFarLift: 0, wingStroke: 1.35,
  // motion
  actSpeed: 1, spinMs: 790, spinWingFlare: 14, spinDizzyAfter: 5,
  // scroll look
  lookDrop: 17, lookSide: 5, lookTilt: 6, lookLean: 2.5, lookHoldMs: 450, lookInMs: 180, lookOutMs: 850,
  // micro expressions when tiles resize
  microWide: 1.3, microSquint: .5, microMs: 600,
};
export type Params = typeof base;
export type Key = keyof Params;
export const savedDefaults: Params = { ...base, ...(saved as Partial<Params>) };
export const params: Params = { ...savedDefaults };
export function setParams(next: Partial<Params>) { Object.assign(params, next); }

export type Shape = { name: string; d: string; fill?: boolean; weight?: number };
// weight: a fixed weight. Stroked shapes without one follow the eye-stroke setting.
export const happyShapes: Shape[] = [
  { name: 'Chevron', d: 'M12 41l7-12.5 7 12.5 M39 41l7-12.5 7 12.5' },
  { name: 'Round arch', d: 'M6 37.5a9.5 9.5 0 0 1 19 0 M38 37.5a9.5 9.5 0 0 1 19 0', weight: 9.5 },
  { name: 'Arch', d: 'M12 42q7-16 14 0 M39 42q7-16 14 0' },
  { name: 'Tall arch', d: 'M10 44q9-20 18 0 M37 44q9-20 18 0' },
  { name: 'Dome', d: 'M10 44a9 9 0 0 1 18 0z M37 44a9 9 0 0 1 18 0z', fill: true, weight: 3 },
  { name: 'Crescent', d: 'M9 45q10-24 20 0q-10-10-20 0z M36 45q10-24 20 0q-10-10-20 0z', fill: true, weight: 3 },
];
export const contentShapes: Shape[] = [
  { name: 'Smile eyes (today)', d: 'M12 37q7 9 14 0 M39 37q7 9 14 0', weight: 8 },
  { name: 'Short pills', d: 'M19 34v8 M45 34v8', weight: 13 },
  { name: 'Gentle slits', d: 'M11 37q7 4 14 0 M38 37q7 4 14 0', weight: 9 },
];
export const spinShapes: Shape[] = [
  { name: '> <', d: 'M13 27l10 9-10 7 M53 27l-10 9 10 7' },
  { name: 'Big > <', d: 'M10 23l15 13-15 13 M56 23l-15 13 15 13' },
  { name: 'Wedges', d: 'M10 24l16 12-16 12z M56 24l-16 12 16 12z', fill: true, weight: 4 },
  { name: 'X X', d: 'M13 25l13 16 M26 25l-13 16 M40 25l13 16 M53 25l-13 16' },
  { name: 'Soft > <', d: 'M13 29q6 4 8 7q-2 3-8 7 M53 29q-6 4-8 7q2 3 8 7' },
];
