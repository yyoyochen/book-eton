import './eton.css';

const ticks = '<path d="M14 78l-6 3 M20 83l-3 5 M78 78l6 3 M72 83l3 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
const concepts = [
  {name:'A · Current', description:'A cautious glance and two small hops.', kind:'impact', graphic:ticks, look:7, right:9},
  {name:'B · Quiet', description:'A subtler glance and shorter hops.', kind:'impact', graphic:ticks, look:3, right:4},
  {name:'C · Curious', description:'A more pronounced look before returning.', kind:'impact', graphic:ticks, look:14, right:9},
  {name:'D · Playful', description:'A lively look and wider first hop.', kind:'impact', graphic:ticks, look:11, right:16},
];
const grid = document.querySelector<HTMLElement>('#grid')!;
const demos: HTMLElement[] = [];
const timers = new WeakMap<HTMLElement,number>();
for (const concept of concepts) {
  const card = document.createElement('section');
  card.className = 'card';
  card.innerHTML = `<div class="card-top"><div><h2></h2><p></p></div><button class="replay">Replay</button></div>
    <div class="demo"><div class="demo-title">Library</div><div class="count"><b>254</b><span>Books</span></div>
    <div class="sort"><span>Sort by</span><div class="pill"><span>Recent</span><span>Quotes</span><span>Title</span><span>Color</span></div></div>
    <div class="dock"><div class="eton-slot"></div><svg class="fx ${concept.kind}" viewBox="0 0 92 100" aria-hidden="true">${concept.graphic}</svg></div></div>`;
  card.querySelector('h2')!.textContent = concept.name;
  card.querySelector('p')!.textContent = concept.description;
  grid.append(card);
  const demo = card.querySelector<HTMLElement>('.demo')!;
  demo.style.setProperty('--look', concept.look+'deg');
  demo.style.setProperty('--right', concept.right+'px');
  demo.style.setProperty('--impact-delay','250ms');
  const host = demo.querySelector<HTMLElement>('.eton-slot')!;
  const sample = document.createElement('div');
  sample.className = 'eton';
  sample.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(50 50) scale(1.13) translate(-50 -50)"><polygon points="50,18 77.7,34 77.7,66 50,82 22.3,66 22.3,34" fill="#1a1a18" stroke="#1a1a18" stroke-width="10" stroke-linejoin="round"/><path transform="matrix(.277,-.16,0,.32,50,50) translate(57.5 50) scale(1.04 1.2) translate(-50 -50)" d="M8 35 Q8 9 34 9 H60 Q96 7 96 33 Q96 45 81 50 Q88 53 88 67 Q88 92 58 92 H34 Q8 92 8 66 Z" fill="white"/><g transform="matrix(.277,.16,0,.32,22.3,34)" fill="white"><g class="eyes"><rect x="10" y="18" width="27" height="48" rx="13.5"/><rect x="54" y="18" width="27" height="48" rx="13.5"/></g></g></g></svg>';
  // Use a button to inherit the live mascot's exact dimensions and dark outline.
  const button = document.createElement('button');
  button.className = sample.className;
  button.type = 'button'; button.tabIndex = -1; button.setAttribute('aria-hidden','true');
  button.innerHTML = sample.innerHTML;
  host.append(button);
  demos.push(demo);
  card.querySelector<HTMLButtonElement>('.replay')!.onclick = () => replay(demo);
}
function replay(demo: HTMLElement) {
  clearTimeout(timers.get(demo));
  demo.classList.remove('open','play','closing');
  void demo.offsetWidth;
  demo.classList.add('open','play');
  timers.set(demo,window.setTimeout(() => {
    demo.classList.remove('open','play');
    demo.classList.add('closing');
  },1900));
}
document.querySelector<HTMLButtonElement>('#all')!.onclick = () => demos.forEach(replay);
const theme = document.querySelector<HTMLButtonElement>('#theme')!;
theme.onclick = () => {
  const dark = theme.getAttribute('aria-pressed') !== 'true';
  theme.setAttribute('aria-pressed',String(dark));
  theme.textContent = dark ? 'Light mode' : 'Dark mode';
  demos.forEach(d => { d.classList.toggle('dark',dark); d.dataset.theme = dark ? 'dark' : 'light'; });
};
