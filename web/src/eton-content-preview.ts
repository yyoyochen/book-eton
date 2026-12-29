import './fonts.css';
import { eton } from './eton';
import { setParams, contentShapes } from './eton-params';

// The real Eton in the Content mood for each eye option. Tap Nuzzle to play the
// pet reaction with that option's eyes. The first tile is what he has today.
const grid = document.getElementById('grid')!;
const friends: { play: () => void }[] = [];
contentShapes.forEach((shape, i) => {
  const tile = document.createElement('div');
  tile.className = 'tile';
  tile.innerHTML = '<div class="eton-slot"></div><div class="small"><div class="eton-slot"></div></div><b></b><span></span><button type="button">Nuzzle</button>';
  tile.querySelector('b')!.textContent = (i ? i + ' · ' : '') + shape.name;
  tile.querySelector('span')!.textContent = ['small U smile eyes', 'relaxed, eyes still open', 'barely curved, sleepy-happy'][i] ?? '';
  grid.append(tile);
  const slots = [...tile.querySelectorAll<HTMLElement>('.eton-slot')];
  const made = slots.map(slot => eton(slot, () => 0, () => false, () => {}, () => true));
  const apply = () => setParams({ contentStyle: i });
  apply();
  made.forEach(f => f.show('Content', 0));
  const play = () => { apply(); made.forEach(f => f.perform('Nuzzle', 'Content')); };
  friends.push({ play });
  tile.querySelector('button')!.addEventListener('click', play);
});
document.getElementById('all')?.addEventListener('click', () => friends.forEach(f => f.play()));
