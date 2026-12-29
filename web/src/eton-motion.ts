import { params } from './eton-params';
export const acts = ['Look around', 'Flutter hop', 'Nuzzle', 'Nod off'] as const;
export type Act = typeof acts[number];

export function stage(svg: SVGSVGElement) {
  let active: Animation[] = [];
  function cancel() {
    active.forEach(a => a.cancel());
    active = [];
  }
  function play(act: Act) {
    cancel();
    const duration = {'Look around':1750,'Flutter hop':1320,'Nuzzle':1720,'Nod off':2480}[act] / params.actSpeed;
    function move(target: string, origin: string, poses: [number,string][]) {
      const node = svg.querySelector<SVGElement>(target)!;
      node.style.transformOrigin = origin;
      active.push(node.animate(poses.map(([offset,transform]) => ({
        offset,transform,easing:'cubic-bezier(.32,0,.2,1)'
      })),{duration}));
    }
    function bodyTrack(...poses:[number,string][]) {
      move('.body','50px 64px',[[0,'none'],...poses,[1,'none']]);
    }
    function gaze(...poses:[number,string][]) {
      move('.eyes','45px 42px',[[0,'none'],...poses,[1,'none']]);
    }
    if (act === 'Look around') {
      // Start in the curious pose: head tilted, looking to the viewer's left. Then
      // look right, then blink and come back to the resting eyes.
      // The eyes drift back to centre slowly and blink on the way, with the same
      // thick closed bars as Sleepy. Nothing jumps at the end.
      const shut = 'scaleX(1.245) scaleY(.27)';
      gaze([.06,'translate(-12px,-4px)'],[.3,'translate(-12px,-4px)'],
        [.44,'translate(12px,-1px)'],[.6,'translate(12px,-1px)'],
        [.74,'translate(5px,0px) '+shut],[.84,'translate(1px,0px) '+shut],
        [.97,'none']);
      bodyTrack([.1,'translate(-2px,1px) rotate(-9deg)'],[.3,'translate(-2px,1px) rotate(-9deg)'],
        [.46,'translate(3px,0px) rotate(7deg)'],[.68,'translate(3px,0px) rotate(7deg)']);
    } else if (act === 'Flutter hop') {
      bodyTrack([.16,'translateY(4px) scale(1.1,.78)'],[.29,'translateY(-8px) scale(.88,1.06)'],
        [.47,'translateY(-13px) rotate(-14deg) scale(.89)'],[.62,'translateY(-10px) rotate(9deg) scale(.94)'],
        [.78,'translateY(4px) scale(1.12,.8)'],[.89,'translateY(-3px) scale(.96,1.02)']);
      gaze([.13,'scaleY(.25)'],[.28,'scaleY(1.2)'],[.72,'scaleY(1.1)'],[.79,'scaleY(.3)']);
    } else if (act === 'Nuzzle') {
      bodyTrack([.18,'translate(-4px,3px) rotate(-13deg) scale(1.03,.94)'],[.38,'translate(5px,-3px) rotate(12deg)'],[.57,'translate(-3px,1px) rotate(-10deg)'],[.75,'rotate(6deg)']);
      gaze([.2,'translateY(4px) scaleY(.88)'],[.55,'translateY(-3px) scaleY(1.05)']);
    } else {
      // Eyes droop shut by .44 (eton.ts then swaps in the closed eyes); a gentle sag, not a squash.
      bodyTrack([.21,'translateY(2px) rotate(-10deg) scale(1.01,.96)'],[.32,'rotate(3deg)'],
        [.62,'translateY(3px) rotate(-15deg) scale(1.02,.93)'],[.82,'translateY(3px) rotate(-15deg) scale(1.01,.94)']);
    }
    return duration;
  }
  return {play,cancel};
}
