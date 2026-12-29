import { eton, type Mood } from './eton';
type Option = { name: string; note: string; d: string; w: number; fill?: boolean };
const happy: Option[] = [
  { name: '1 · Today', note: 'thin arch (old weight 5)', d: 'M12 42q7-16 14 0 M39 42q7-16 14 0', w: 5 },
  { name: '2 · Thicker arch', note: 'same shape, weight 8', d: 'M12 42q7-16 14 0 M39 42q7-16 14 0', w: 8 },
  { name: '3 · Soft arch', note: 'taller, rounder', d: 'M10 44q9-20 18 0 M37 44q9-20 18 0', w: 8 },
  { name: '4 · Dome', note: 'solid half circles', d: 'M10 44a9 9 0 0 1 18 0z M37 44a9 9 0 0 1 18 0z', w: 3, fill: true },
  { name: '5 · Crescent', note: 'tapered smile eyes', d: 'M9 45q10-24 20 0q-10-10-20 0z M36 45q10-24 20 0q-10-10-20 0z', w: 3, fill: true },
  { name: '6 · Chevron', note: 'pointed ^ ^', d: 'M11 44l8-15 8 15 M38 44l8-15 8 15', w: 8 },
];
const spin: Option[] = [
  { name: '1 · Today', note: 'thin > < (old weight 5)', d: 'M15 27l10 9-10 7 M51 27l-10 9 10 7', w: 5 },
  { name: '2 · Thicker > <', note: 'same shape, weight 8', d: 'M15 27l10 9-10 7 M51 27l-10 9 10 7', w: 8 },
  { name: '3 · Big bold > <', note: 'taller, wider', d: 'M12 23l15 13-15 13 M54 23l-15 13 15 13', w: 8 },
  { name: '4 · Solid wedges', note: 'filled triangles', d: 'M12 24l16 12-16 12z M54 24l-16 12 16 12z', w: 4, fill: true },
  { name: '5 · Dizzy X X', note: 'crossed out, spinning', d: 'M13 25l13 16 M26 25l-13 16 M40 25l13 16 M53 25l-13 16', w: 8 },
  { name: '6 · Soft > <', note: 'rounded, smaller', d: 'M17 29q6 4 8 7q-2 3-8 7 M49 29q-6 4-8 7q2 3 8 7', w: 8 },
];
function tiles(id: string, options: Option[], mood: Mood) {
  const row = document.getElementById(id)!;
  for (const o of options) {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.innerHTML = '<div class="eton-slot"></div><div class="small"><div class="eton-slot"></div></div><b></b><span></span>';
    tile.querySelector('b')!.textContent = o.name;
    tile.querySelector('span')!.textContent = o.note;
    row.append(tile);
    for (const slot of tile.querySelectorAll<HTMLElement>('.eton-slot')) {
      const friend = eton(slot, () => 0, () => false, () => {}, () => true);
      friend.show(mood, 0);
      const path = slot.querySelector('.eyes path')!;
      path.setAttribute('d', o.d);
      path.setAttribute('stroke-width', String(o.w));
      path.setAttribute('fill', o.fill ? 'white' : 'none');
      path.setAttribute('stroke-linejoin', 'round');
    }
  }
}
tiles('happy', happy, 'Happy');
tiles('spin', spin, 'Playful');
