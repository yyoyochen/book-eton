import { eton, moods } from './eton';
const grid = document.getElementById('grid')!;
for (const mood of moods) {
  const tile = document.createElement('div');
  tile.className = 'tile';
  tile.innerHTML = '<div class="eton-slot"></div><div class="small"><div class="eton-slot"></div></div><b></b>';
  tile.querySelector('b')!.textContent = mood;
  grid.append(tile);
  for (const slot of tile.querySelectorAll<HTMLElement>('.eton-slot')) eton(slot, () => 0, () => false, () => {}, () => true).show(mood, 0);
}
