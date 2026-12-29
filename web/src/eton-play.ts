import { acts } from './eton-motion';
import { eton, moods } from './eton';
const index = (id:string) => document.querySelector<HTMLSelectElement>('#'+id)!.selectedIndex;
const host = document.querySelector<HTMLElement>('.eton-slot')!;
const friend = eton(host, () => index('level'), () => !!index('language'));
const expressions = {'Look around':'Curious','Flutter hop':'Surprised','Nuzzle':'Content','Nod off':'Sleepy'} as const;
for (const act of acts) {
  const b = document.createElement('button');
  b.textContent = act;
  b.onclick = () => { friend.perform(act,expressions[act]); };
  document.querySelector('#acts')!.append(b);
}
const controls = document.querySelector('#moods')!;
for (const mood of moods) {
  const b = document.createElement('button');
  b.textContent = mood;
  b.onclick = () => { friend.activity(); friend.show(mood, 3200); };
  controls.append(b);
}
new MutationObserver(() => {
  for (const b of controls.children) b.setAttribute('aria-pressed', String(b.textContent === host.querySelector('.eton')?.getAttribute('data-mood')));
}).observe(host,{subtree:true,attributes:true,attributeFilter:['data-mood']});
function greet() {
  friend.activity();
  friend.show((['Shy','Curious','Happy','Playful'] as const)[index('level')]);
}
document.querySelectorAll('select').forEach(s => s.onchange = greet);
document.querySelector<HTMLButtonElement>('#greet')!.onclick = greet;
const flap = document.querySelector<HTMLButtonElement>('#flap')!;
flap.onclick = () => { friend.activity(); friend.flap(); };
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const syncMotion = () => { flap.hidden = motion.matches; };
motion.addEventListener('change', syncMotion);
syncMotion();
greet();
