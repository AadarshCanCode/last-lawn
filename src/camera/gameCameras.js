// The three gameplay angles, with eased moves between them, a breathing
// hand-held sway and impact shake.
import * as THREE from 'three';

export const VIEWS = {
  1: { name: 'Tactical', pos: new THREE.Vector3(0, 29, 13.5), look: new THREE.Vector3(0, 0, -4.8), fov: 42, fit: true },
  2: { name: 'Street', pos: new THREE.Vector3(4.5, 3.3, 13.2), look: new THREE.Vector3(-1.5, 0.2, -6.5), fov: 54 },
  3: { name: 'Corner', pos: new THREE.Vector3(29, 7.5, 13), look: new THREE.Vector3(-1, 0, -5.5), fov: 46 },
};

const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function createGameCameras(camera) {
  const from = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50 };
  const cur = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50 };
  const look = new THREE.Vector3();
  let target = VIEWS[1];
  let k = 1, dur = 1.2, current = 1, t = 0, shakeAmt = 0;
  let override = null; // {pos, look, fov} to look at something special (a broken door)
  const tmp = new THREE.Vector3();

  // start a move from wherever the camera is now (it may have been driven by a cinematic)
  function capture(goal) {
    from.pos.copy(camera.position);
    camera.getWorldDirection(tmp);
    from.look.copy(camera.position).addScaledVector(tmp, camera.position.distanceTo(goal.look));
    from.fov = camera.fov;
  }

  function set(n, { instant = false, duration = 1.2 } = {}) {
    if (!VIEWS[n]) return;
    current = n;
    override = null;
    target = VIEWS[n];
    if (instant) { k = 1; const g = fit(target); cur.pos.copy(g.pos); cur.look.copy(g.look); cur.fov = g.fov; apply(0); return; }
    capture(target);
    k = 0; dur = duration;
  }

  function focusOn(pos, lookAt, fov = 40, duration = 2) {
    override = { pos: pos.clone(), look: lookAt.clone(), fov };
    capture(override);
    k = 0; dur = duration;
  }

  function apply(dt) {
    t += dt;
    const sway = override ? 0.6 : (current === 2 ? 1 : 0.5);
    const sx = (Math.sin(t * 0.37) * 0.6 + Math.sin(t * 0.91) * 0.25) * 0.05 * sway;
    const sy = (Math.sin(t * 0.53) * 0.5 + Math.sin(t * 1.27) * 0.2) * 0.04 * sway;
    shakeAmt = Math.max(0, shakeAmt - dt * 2.2);
    const s = shakeAmt * shakeAmt;
    camera.position.copy(cur.pos).add(tmp.set(sx + (Math.random() - 0.5) * s * 0.5, sy + (Math.random() - 0.5) * s * 0.4, 0));
    look.copy(cur.look).add(tmp.set(sx * 0.4 + (Math.random() - 0.5) * s * 0.25, sy * 0.4 + (Math.random() - 0.5) * s * 0.25, 0));
    camera.lookAt(look);
    if (camera.fov !== cur.fov) { camera.fov = cur.fov; camera.updateProjectionMatrix(); }
  }

  // narrow windows pull the camera back so the whole 26 m board still fits
  const fitted = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50 };
  function fit(v) {
    const f = v.fit ? Math.max(1, Math.pow(1.6 / camera.aspect, 0.85)) : 1;
    fitted.look.copy(v.look);
    fitted.pos.copy(v.pos).sub(v.look).multiplyScalar(f).add(v.look);
    fitted.fov = v.fov;
    return fitted;
  }

  function update(dt) {
    const goal = fit(override || target);
    if (k < 1) {
      k = Math.min(1, k + dt / dur);
      const e = ease(k);
      cur.pos.lerpVectors(from.pos, goal.pos, e);
      // arc a little higher mid-move so the camera doesn't skim through houses
      cur.pos.y += Math.sin(Math.PI * e) * (override ? 0 : 3);
      cur.look.lerpVectors(from.look, goal.look, e);
      cur.fov = from.fov + (goal.fov - from.fov) * e;
    } else {
      cur.pos.copy(goal.pos); cur.look.copy(goal.look); cur.fov = goal.fov;
    }
    apply(dt);
  }

  return {
    set, update, focusOn,
    shake(a = 0.5) { shakeAmt = Math.min(1.2, shakeAmt + a); },
    get current() { return current; },
    get look() { return cur.look; },
    get moving() { return k < 1; },
  };
}
