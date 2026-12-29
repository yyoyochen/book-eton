import './fonts.css';
import { eton } from './eton';

// Real Eton asleep with different z z z treatments. Each tile swaps the z shapes and
// adds a variant class; the animations for the variants live in eton-zzz-preview.html.
const flat = '<path d="M74.5 14h6l-6 4h6"/><path d="M84.8 3.2h7.5l-7.5 5h7.5"/><path d="M96.3 -9h9.5l-9.5 6h9.5"/>';
const tall = '<path d="M75 11h5l-5 7h5"/><path d="M83.5 1h6.5l-6.5 9h6.5"/><path d="M94 -12h8l-8 11h8"/>';
const tilt = (d: string, cx: number, cy: number) => `<g transform="rotate(-14 ${cx} ${cy})">${d}</g>`;
const variants: { cls: string; name: string; note: string; paths: string; bub?: string }[] = [
  { cls: 'v1', name: 'Staggered (today)', note: 'Small to large in, then out in the same order', paths: flat },
  { cls: 'v2', name: 'One at a time', note: 'Each z is fully gone before the next appears', paths: flat },
  { cls: 'v3', name: 'Floating up', note: 'Same order, each z rises a little as it fades', paths: flat },
  { cls: 'v4', name: 'One growing Z', note: 'A single z that swells and fades', paths: '<path d="M82 6h7l-7 5h7"/>' },
  { cls: 'v5', name: 'Two Zs', note: 'A small z then a big z', paths: '<path d="M78 10h6l-6 4h6"/><path d="M91 -5h9.5l-9.5 6h9.5"/>' },
  { cls: 'v6', name: 'Tilted', note: 'Each z leans back like a comic letter', paths: flat.split('/>').filter(Boolean).map((p, i) => tilt(p + '/>', [77.5, 88.5, 101][i], [16, 5.7, -6][i])).join('') },
  { cls: 'v7', name: 'Extra chubby', note: 'Heavier line, same shape', paths: flat },
  { cls: 'v8', name: 'Stay, then fade together', note: 'All three hold, then all fade out', paths: tall },
];
// A teardrop bubble on the viewer's left of the cube, its tail touching the face edge (like the anime refs).
const ink = 'stroke="#1a1a18" stroke-width="1.3" stroke-linejoin="round"';
const bubble = (s: number) => `<g transform="translate(24 61)"><g class="snot" style="scale:${s}"><path d="M0 0C-3 -1 -4 -2 -4 -5C-3 -11 -7 -16 -12 -16C-17 -16 -20 -12 -20 -8C-20 -3 -16 0 -11 0C-7 0 -3 .5 0 0Z" fill="#fff" fill-opacity=".55" ${ink}/><ellipse cx="-11" cy="-7.5" rx="5" ry="4" fill="#1a1a18" fill-opacity=".12"/><circle cx="-14.5" cy="-12" r="1.5" fill="#fff"/></g></g>`;
const rays = '<g class="rays" fill="none" stroke="#1a1a18" stroke-width="1.3" stroke-linecap="round"><path d="M-3 52h-4M0 41l-3-3M10 35v-4M19 40l3-3"/></g>';
variants.push(
  { cls: 'v0 sb-breathe', name: 'Snot bubble: breathing', note: 'Swells and shrinks with each breath', paths: '', bub: bubble(1.4) },
  { cls: 'v0 sb-pop', name: 'Snot bubble: pops', note: 'Swells, pops with comic rays, starts again', paths: '', bub: bubble(1.4) + rays },
  { cls: 'v0 sb-breathe', name: 'Bubble + Zs', note: 'Breathing bubble with the staggered Zs', paths: flat, bub: bubble(1.4) },
  { cls: 'v0 sb-small', name: 'Small bubble', note: 'A smaller, quicker breathing bubble', paths: '', bub: bubble(1) },
);
const grid = document.getElementById('grid')!;
for (const v of variants) {
  const tile = document.createElement('div');
  tile.className = 'tile ' + v.cls;
  tile.innerHTML = '<div class="eton-slot"></div><div class="small"><div class="eton-slot"></div></div><b></b><span></span>';
  tile.querySelector('b')!.textContent = v.name;
  tile.querySelector('span')!.textContent = v.note;
  grid.append(tile);
  tile.querySelectorAll<HTMLElement>('.eton-slot').forEach((slot) => {
    const friend = eton(slot, () => 0, () => false, () => {}, () => true);
    friend.show('Sleepy', 0);
    const zzz = slot.querySelector('.eton-zzz');
    if (zzz) zzz.innerHTML = v.paths;
    if (v.bub) slot.querySelector('.face')!.parentElement!.insertAdjacentHTML('beforeend', v.bub);
  });
}
