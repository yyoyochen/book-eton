import { params } from './eton-params';

// Original two-lobed logo contour. Horizontal edges become lines so each
// control point can move in depth independently during the stroke.
const contour = [
  [8,35], [8,9,34,9], [60,9], [96,7,96,33], [96,45,81,50],
  [88,53,88,67], [88,92,58,92], [34,92], [8,92,8,66],
];

// Time, swing away from the cube, lift, twist. The tip trails the root.
const beats = [
  [0,0,0,0], [.1,6,-5,6], [.26,29,30,16], [.42,51,-10,38],
  [.59,28,27,14], [.75,49,-9,36], [.91,9,4,7], [1,0,0,0],
];
export function pose(t: number, reach = 1) {
  const i = beats.findIndex(frame => frame[0] >= t);
  if (i <= 0) return [0,0,0];
  const a = beats[i-1], b = beats[i];
  const f = (1-Math.cos(Math.PI*(t-a[0])/(b[0]-a[0])))/2;
  return [1,2,3].map(k => (a[k]+(b[k]-a[k])*f)*params.wingSwing*reach*Math.PI/180);
}

// `widen` fattens the wing's body (its width) during the flap only.
// `reach` scales how far the wing swings out from the cube (1 = full flap).
export function wingPath(t: number, widen = 1, lengthen = 1, reach = 1) {
  const {sin,cos} = Math;
  function project(u: number,v: number) {
    const span = (u-8)/88;
    const [yaw,lift,roll] = pose(t - .048*span*sin(Math.PI*t), reach);
    // Short and chubby: 25% less span than the logo contour, 18% more body.
    // At rest the wing is exactly the logo's. The short, chubby shape blends in
    // only while it flaps, so the start and end poses match the logo.
    const k = Math.min(1,t/.22,(1-t)/.22);
    const blend = k <= 0 ? 0 : k*k*(3-2*k);
    const x = (u-8)*(params.wingRestSpan+(params.wingSpan*lengthen-params.wingRestSpan)*blend)*.277*Math.SQRT2;
    const y = (v-62)*(params.wingRestBody+(params.wingBody*widen-params.wingRestBody)*blend)*.32*Math.sqrt(1.5);
    const twist = roll*(.76+.24*span);
    const along = x*cos(lift)+y*cos(twist)*sin(lift);
    const down = y*cos(twist)*cos(lift)-x*sin(lift);
    const out = -y*sin(twist);
    const side = along*cos(yaw)-out*sin(yaw);
    const forward = along*sin(yaw)+out*cos(yaw);
    // Project from above the front corner. Keep the hinge fixed on the icon.
    const depth = (side+forward-down)/Math.sqrt(3);
    const scale = 1/(1-depth*sin(Math.PI*t)/220);
    const px = 53.82814 + scale*(side+forward)/Math.SQRT2;
    // The wing's base lifts while it flaps, then settles back to the logo's position.
    const py = 68.3968 - params.wingHingeRise*blend + scale*(forward-side+2*down)/Math.sqrt(6);
    return px.toFixed(2)+' '+py.toFixed(2);
  }
  return contour.map(([x,y,u,v],i) => u === undefined
    ? (i ? 'L':'M')+project(x,y)
    : 'Q'+project(x,y)+' '+project(u,v)).join('')+'Z';
}

// Front corner to left corner of the cube, in icon units: opposite faces are one translation apart.
const FAR_SHIFT = [27.7,16];
export function wingMotion(path: SVGPathElement, far: SVGPathElement) {
  let frame = 0;
  const rest = wingPath(0);
  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    far.style.display = 'none';
    path.removeAttribute('transform');
    path.setAttribute('d',rest);
    path.setAttribute('stroke-width','0');
  }
  reset();
  function play() {
    if (frame) return;
    const start = performance.now();
    function draw(now: number) {
      const t = Math.max(0,(now-start)/params.wingFlapMs);
      if (t >= 1) return reset();
      const shape = wingPath(t, params.wingNearWidth, params.wingNearLength);
      const open = Math.sin(Math.min(1, t/.23, (1-t)/.2)*Math.PI/2);
      const hold = Math.sin(Math.min(1, t/.08, (1-t)/.08)*Math.PI/2); // flat rotation stays on for the whole flap
      const mover = (lift: number, turn: number) => `translate(${54*.16*open+2*open} ${68*.16*open}) scale(${(1-.16*open)*(1+(params.wingNearScale-1)*open)}) rotate(${-lift*open-turn*hold} ${params.wingPivotX} ${params.wingPivotY})`;
      const move = mover(params.wingNearLift, params.wingNearTurn);
      path.setAttribute('transform',move);
      path.setAttribute('d',shape);
      // The far wing is an exact copy of this wing, moved to the opposite face of
      // the cube (one cube width back along the face normal), then pushed out a bit so
      // part of it shows past the body. Drawn under the body.
      far.style.display = '';
      far.setAttribute('d',shape);
      far.setAttribute('transform',`translate(${-FAR_SHIFT[0]-params.wingFarOutX} ${-FAR_SHIFT[1]-params.wingFarOutUp}) translate(53.8 68.4) scale(${params.wingFarScale}) translate(-53.8 -68.4) `+mover(params.wingFarLift, params.wingFarTurn));
      // A thin ink edge keeps the open wing legible against light paper.
      const ink = String(params.wingStroke*Math.sin(Math.PI*t));
      path.setAttribute('stroke-width',ink);
      // The far wing keeps its outline all the way to the end; it is drawn under the body.
      far.setAttribute('stroke-width',String(params.wingStroke));
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  }
  return {play,reset};
}
