import { params } from './eton-params';
// Rotate the four vertical edges of the cube. Project the eyes and each
// folded wing onto their own side, hiding the surfaces facing away.
export function turntable(svg: SVGSVGElement) {
  const cube = svg.querySelector('polygon')!;
  const original = cube.getAttribute('points')!;
  const face = svg.querySelector<SVGGElement>('.face')!;
  const eyesAtRest = face.getAttribute('transform')!;
  const side = svg.querySelector<SVGGElement>('.wing-side')!;
  const opposite = side.cloneNode(true) as SVGGElement;
  opposite.removeAttribute('class');
  opposite.style.display = 'none';
  cube.after(opposite);
  let frame = 0;

  function reset() {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    cube.setAttribute('points', original);
    opposite.style.display = 'none';
    face.setAttribute('transform', eyesAtRest);
    side.removeAttribute('transform');
    face.style.display = side.style.display = '';
  }

  // The wing hangs on a spring: spin speed flings it outward and a little up,
  // and it lags then overshoots as the spin starts and stops.
  let flare = 0, flareSpeed = 0;
  function draw(angle: number, lift = 0, stretch = 1) {
    const corners = [0,1,2,3].map(i => {
      const a = angle + i*Math.PI/2;
      return {x:50+27.7*Math.sin(a), y:34+16*Math.cos(a)};
    });
    const left = corners.reduce((a,b)=>a.x<b.x?a:b);
    const right = corners.reduce((a,b)=>a.x>b.x?a:b);
    const top = corners.reduce((a,b)=>a.y<b.y?a:b);
    const bottom = corners.reduce((a,b)=>a.y>b.y?a:b);
    const point = (p:typeof left,h=0) => p.x+','+(p.y+h);
    cube.setAttribute('points',[point(top),point(right),point(right,32),point(bottom,32),point(left,32),point(left)].join(' '));
    const [front,r,back,l] = corners;
    const dx = front.x-l.x;
    face.style.display = dx > 0 ? '' : 'none';
    face.setAttribute('transform',`matrix(${dx/100} ${(front.y-l.y)/100} 0 .32 ${l.x} ${l.y})`);
    const near = r.x>front.x;
    side.style.display = near ? '' : 'none';
    opposite.style.display = near ? 'none' : '';
    const [a,b] = near ? [front,r] : [l,back];
    (near ? side : opposite).setAttribute('transform',
      `translate(${a.x} ${a.y}) matrix(${(b.x-a.x)/27.7} ${(b.y-a.y+16)/27.7} 0 1 0 0) translate(-50 -50) rotate(${lift.toFixed(2)} 53.8 68.4) translate(53.8 68.4) scale(${stretch.toFixed(3)} 1) translate(-53.8 -68.4)`);
  }

  function play(direction: number) {
    reset();
    const start = performance.now();
    let before = start;
    flare = flareSpeed = 0;
    const turnsAt = (t: number) => t<.85 ? 1.018*(1-Math.cos(Math.PI*t/.85))/2 : 1+.009*(1+Math.cos(Math.PI*(t-.85)/.15));
    const peak = 1.018*Math.PI/.85/2;
    function step(now: number) {
      const t = Math.max(0,(now-start)/params.spinMs);
      if (t>=1) return reset();
      const turns = turnsAt(t);
      // Normalised spin speed (0..1) and how fast it is changing.
      const speed = Math.abs(turnsAt(Math.min(1,t+.01))-turnsAt(Math.max(0,t-.01)))/.02/peak;
      const accel = (turnsAt(Math.min(1,t+.02))-2*turnsAt(t)+turnsAt(Math.max(0,t-.02)))/(.02*.02)/(peak*Math.PI/.85);
      const dt = Math.min(.034,(now-before)/1000); before = now;
      const target = params.spinWingFlare*(speed*speed - .5*Math.max(-1,Math.min(1,accel)));
      flareSpeed += (90*(target-flare) - 9*flareSpeed)*dt;
      flare += flareSpeed*dt;
      draw(direction*2*Math.PI*turns, -flare, 1 + Math.max(0,flare)*.004);
      frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
  }
  return {play, reset};
}

export function gesture(dx:number, dy:number, ms:number) {
  const distance = Math.abs(dx);
  if (Math.abs(dy)>Math.max(9,distance)) return 'scroll';
  if (distance<10) return 'tap';
  if (distance>=30 && distance/Math.max(ms,1)>=.55) return 'spin';
  return 'pet';
}
