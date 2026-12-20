// SKYN AR for Android Chrome (WebXR): waits for a trustworthy floor before placing the model at true size.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const cache = {}, dl = {};
export function preloadSkynAR(src) {
  if (!cache[src]) { dl[src] = 0;
    cache[src] = new GLTFLoader().loadAsync(src, (e) => { dl[src] = e.total ? e.loaded / e.total : 1 - Math.exp(-e.loaded / 6e6); });
    cache[src].then(() => { dl[src] = 1; }, () => {}); }
  return cache[src];
}

// SKYN loader shown over the camera: white ring that fills with lime + a line of text
function makeHud(root) {
  if (!root) return { set() {}, done() {}, remove() {} };
  const css = document.createElement('style');
  css.textContent = `
  .skhud{position:absolute;left:50%;top:27%;transform:translate(-50%,-50%);width:200px;text-align:center;pointer-events:none;transition:opacity .5s}
  .skhud .disk{position:relative;width:132px;height:132px;margin:0 auto;border-radius:50%;background:rgba(40,40,40,.45);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
  .skhud svg{position:absolute;inset:0;transform:rotate(-90deg)}
  .skhud .bg{fill:none;stroke:rgba(255,255,255,.9);stroke-width:7}
  .skhud .fg{fill:none;stroke:#DDF315;stroke-width:7;stroke-linecap:round;transition:stroke-dashoffset .35s ease}
  .skhud .spin{fill:none;stroke:rgba(221,243,21,.55);stroke-width:7;stroke-linecap:round;stroke-dasharray:28 330;transform-origin:50% 50%;animation:skspin 1.4s linear infinite}
  @keyframes skspin{to{transform:rotate(360deg)}}
  .skhud .pct{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;color:#fff;font:600 28px/1 'Chakra Petch',system-ui,sans-serif}
  .skhud .brand{font:900 13px/1 system-ui,sans-serif;letter-spacing:.25em;color:#DDF315;margin-top:6px}
  .skhud .phone{display:none;width:30px;height:30px;margin-top:2px;animation:sksway 1.8s ease-in-out infinite}
  .skhud.floor .phone{display:block} .skhud.floor .brand{display:none}
  @keyframes sksway{0%,100%{transform:translateX(-9px) rotate(-12deg)}50%{transform:translateX(9px) rotate(12deg)}}
  .skhud .sub{margin-top:4px;color:#e8e8e2;font:500 14px/1.3 'Chakra Petch',system-ui,sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.8)}
  .skhud .lbl{margin-top:14px;color:#fff;font:600 17px/1.35 'Chakra Petch',system-ui,sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.8);direction:ltr}
  .skhint{position:absolute;left:0;right:0;bottom:44px;text-align:center;color:#fff;font:600 16px/1.3 'Chakra Petch',system-ui,sans-serif;text-shadow:0 1px 4px #000;direction:ltr;transition:opacity .6s;pointer-events:none}`;
  const el = document.createElement('div'); el.className = 'skhud';
  const C = 2 * Math.PI * 58;
  el.innerHTML = `<div class="disk"><svg viewBox="0 0 132 132"><circle class="bg" cx="66" cy="66" r="58"/><circle class="spin" cx="66" cy="66" r="58"/><circle class="fg" cx="66" cy="66" r="58" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><div class="pct"><span class="n">0%</span><svg class="phone" viewBox="0 0 48 48" style="position:static;transform:none"><rect x="15" y="5" width="18" height="34" rx="4" fill="none" stroke="#fff" stroke-width="3"/><circle cx="24" cy="34" r="1.8" fill="#fff"/><path d="M8 42 Q24 50 40 42" fill="none" stroke="#DDF315" stroke-width="2.5" stroke-linecap="round"/></svg><span class="brand">SKYN</span></div></div><div class="lbl"></div><div class="sub"></div>`;
  root.appendChild(css); root.appendChild(el);
  const fg = el.querySelector('.fg'), n = el.querySelector('.n'), lbl = el.querySelector('.lbl'), sub = el.querySelector('.sub');
  let shown = 0, lastLbl = '', lastSub = '';
  return {
    floor(on) { el.classList.toggle('floor', !!on); },
    set(frac, text, subText = '') { if (subText !== lastSub) { lastSub = subText; sub.textContent = subText; } frac = Math.max(0, Math.min(1, frac)); if (Math.abs(frac - shown) > 0.004) { shown = frac; fg.style.strokeDashoffset = C * (1 - frac); n.textContent = Math.round(frac * 100) + '%'; }
      if (text !== lastLbl) { lastLbl = text; lbl.textContent = text; } },
    done(hintText) { this.floor(false); this.set(1, ''); n.textContent = '✓'; setTimeout(() => { el.style.opacity = 0; }, 450);
      if (hintText) { const h = document.createElement('div'); h.className = 'skhint'; h.textContent = hintText; root.appendChild(h);
        setTimeout(() => { h.style.opacity = 0; }, 3500); setTimeout(() => h.remove(), 4300); } },
    remove() { el.remove(); css.remove(); }
  };
}

export async function skynArSupported() {
  try { return !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar')); } catch { return false; }
}

// opts: { src, overlay (element), msg (element), onEnd(), log(text) }
export async function startSkynAR(opts) {
  const log = opts.log || (() => {});
  const say = (t) => { if (opts.msg) opts.msg.textContent = t; };
  const steps = []; const step = (t) => { steps.push(t); log('D: ' + t); if (opts.dbg) opts.dbg.textContent = steps.join(' › '); };
  // overlay must be visible before AR starts (Chrome shows it full screen over the camera)
  if (opts.overlay) opts.overlay.style.display = 'block';
  step('1 tap');

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x888877, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(0.6, 3, 0.8); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 6; sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, near: 0.1, far: 6 });

  // reticle: target with corner brackets on a fading dot grid (drawn once into a texture)
  const rc = document.createElement('canvas'); rc.width = rc.height = 512; const g = rc.getContext('2d'); const M = 256;
  for (let x = 16; x < 512; x += 32) for (let y = 16; y < 512; y += 32) { const d = Math.hypot(x - M, y - M) / M; if (d > 1) continue;
    g.fillStyle = `rgba(255,255,255,${(0.55 * (1 - d)).toFixed(3)})`; g.beginPath(); g.arc(x, y, (x - M) % 128 === 0 && (y - M) % 128 === 0 ? 4 : 2.2, 0, 7); g.fill(); }
  g.strokeStyle = '#fff'; g.lineCap = 'round';
  g.lineWidth = 9; g.beginPath(); g.arc(M, M, 92, 0, 7); g.stroke();
  g.lineWidth = 3; g.setLineDash([10, 10]); g.beginPath(); g.arc(M, M, 64, 0, 7); g.stroke(); g.setLineDash([]);
  g.lineWidth = 6; g.beginPath(); g.moveTo(M - 140, M); g.lineTo(M - 40, M); g.moveTo(M + 40, M); g.lineTo(M + 140, M); g.moveTo(M, M - 140); g.lineTo(M, M - 40); g.moveTo(M, M + 40); g.lineTo(M, M + 140); g.stroke();
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.moveTo(M + sx * 125, M + sy * 85); g.lineTo(M + sx * 125, M + sy * 125); g.lineTo(M + sx * 85, M + sy * 125); g.stroke(); }
  g.fillStyle = '#fff'; g.beginPath(); g.arc(M, M, 7, 0, 7); g.fill();
  const rtex = new THREE.CanvasTexture(rc); rtex.colorSpace = THREE.SRGBColorSpace;
  const reticle = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: rtex, color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
  reticle.matrixAutoUpdate = false; reticle.visible = false; reticle.renderOrder = 10; scene.add(reticle);

  // ask for AR immediately, while the tap still counts (no waiting before this line)
  let session;
  try {
    session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors'],
      domOverlay: opts.overlay ? { root: opts.overlay } : undefined });
  } catch (e) { if (opts.overlay) opts.overlay.style.display = 'none'; throw e; }
  step('2 session');
  const hud = makeHud(opts.overlay); hud.set(0, 'Opening camera…');
  let frames = 0, ended = false;
  if (opts.close) opts.close.onclick = () => { try { session.end(); } catch {} };
  try {
    renderer.xr.setReferenceSpaceType('local');
    await renderer.xr.setSession(session);
    step('3 renderer');
  } catch (e) { step('ERR setSession: ' + e.message); say('Something went wrong: ' + e.message); setTimeout(() => session.end().catch(() => {}), 4000); throw e; }
  setTimeout(() => { if (!ended && frames === 0) { step('ERR no camera frames'); say('The camera didn\u2019t start. Tap ✕ and try again.'); } }, 3000);
  try { const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose(); step('4 light'); }
  catch (e) { step('light skipped: ' + e.message); }

  // model (placed inside "holder", which sits on the floor point); loading continues while the camera is already on
  const holder = new THREE.Group(); holder.visible = false; scene.add(holder);
  sun.target = holder; holder.add(sun);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.3 }));
  shadow.receiveShadow = true; shadow.position.y = 0.002; holder.add(shadow);
  let mixer = null, ready = false;
  preloadSkynAR(opts.src).then(gltf => {
    const model = gltf.scene;
    model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    holder.add(model);
    if (gltf.animations.length) { mixer = new THREE.AnimationMixer(model); mixer.clipAction(gltf.animations[0]).play(); }
    ready = true; step('6 model');
  }).catch(e => { say('The model didn\u2019t load. Check your connection.'); log('load error: ' + e.message); });

  const ref = renderer.xr.getReferenceSpace();
  let hitSource, pointSource = null, placedFrom = '', viewerRef = null, pointAskedAt = 0;
  let noPoints = false; try { noPoints = localStorage.getItem('skyn_nopoints') === '1'; } catch {}
  try { const viewerSpace = await session.requestReferenceSpace('viewer'); hitSource = await session.requestHitTestSource({ space: viewerSpace });
    viewerRef = viewerSpace; step('5 floor-search'); }
  catch (e) { step('ERR hit-test: ' + e.message); say('Something went wrong: ' + e.message); }
  log('session started; dom-overlay=' + !!session.domOverlayState + ' anchors=' + ('createAnchor' in (XRHitTestResult.prototype || {})));

  // floor validation state
  const hist = []; // {t, y, drop}
  let placed = false, anchor = null, lastHit = null, stableSince = 0, yaw = 0, rejectedDrop = 0;
  // a phone held by a standing/sitting person is ~0.8–1.9 m above the floor; ARCore also needs some movement to measure well
  const MIN_DROP = 0.8, MAX_DROP = 1.95, HOLD_MS = 1200, TOL = 0.04, MIN_PATH = 0.35, MIN_TIME = 2500;
  let path = 0, lastCam = null, t0 = 0, floorY = null, lowerSince = 0, lowerY = 0;

  const place = (hit, pose) => {
    holder.position.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z);
    const cam = renderer.xr.getCamera();
    const c = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    yaw = Math.atan2(c.x - holder.position.x, c.z - holder.position.z);
    holder.rotation.set(0, yaw, 0); holder.visible = true; placed = true; reticle.visible = false; floorY = holder.position.y; placedFrom = lastHit && lastHit.isPoint ? 'point' : 'plane'; log('placed from ' + placedFrom);
    if (anchor) { try { anchor.delete(); } catch {} anchor = null; }
    if (hit.createAnchor) hit.createAnchor().then(a => { anchor = a; }).catch(() => {});
    hud.done('Drag to turn it \u00b7 two fingers to move it'); say(''); log('placed at drop ' + (c.y - holder.position.y).toFixed(2) + ' m');
  };

  // gestures: one finger drags the model along the floor, two fingers twist to turn it
  const ov = opts.overlay; const ray = new THREE.Raycaster(); const fplane = new THREE.Plane(); const hitPt = new THREE.Vector3();
  let drag = null, twist = null;
  const floorPoint = (x, y) => {
    const xc = renderer.xr.getCamera(); const cam = (xc.cameras && xc.cameras[0]) || xc;
    ray.setFromCamera(new THREE.Vector2(x / window.innerWidth * 2 - 1, -(y / window.innerHeight) * 2 + 1), cam);
    fplane.set(new THREE.Vector3(0, 1, 0), -holder.position.y);
    const p = ray.ray.intersectPlane(fplane, hitPt); return p && p.distanceTo(ray.ray.origin) < 8 ? p.clone() : null; };
  const ang = (e) => Math.atan2(e.touches[1].clientY - e.touches[0].clientY, e.touches[1].clientX - e.touches[0].clientX);
  const mid = (e) => [(e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2];
  let spin = null;
  const down = (e) => { if (!placed || (e.target.closest && e.target.closest('button'))) return;
    if (e.touches.length >= 2) { spin = null; const [mx, my] = mid(e); const p = floorPoint(mx, my);
      twist = { a: ang(e), yaw }; drag = p ? { off: holder.position.clone().sub(p) } : null; return; }
    spin = { x: e.touches[0].clientX, yaw }; };
  const move = (e) => { if (!placed) return;
    if (e.touches.length >= 2 && twist) {
      yaw = twist.yaw - (ang(e) - twist.a); holder.rotation.y = yaw;
      if (drag) { const [mx, my] = mid(e); const p = floorPoint(mx, my);
        if (p) { holder.position.x = p.x + drag.off.x; holder.position.z = p.z + drag.off.z; if (anchor) { try { anchor.delete(); } catch {} anchor = null; } } }
      return; }
    if (spin && e.touches.length === 1) { yaw = spin.yaw + (e.touches[0].clientX - spin.x) * 0.012; holder.rotation.y = yaw; } };
  const up = (e) => { if (e.touches.length === 0) { drag = null; twist = null; spin = null; } else if (e.touches.length === 1) { twist = null; drag = null; spin = { x: e.touches[0].clientX, yaw }; } };
  if (ov) { ov.addEventListener('touchstart', down, { passive: true }); ov.addEventListener('touchmove', move, { passive: true }); ov.addEventListener('touchend', up); ov.addEventListener('touchcancel', up); }

  const clock = new THREE.Clock(); let loopErr = false, floorFrac = 0, floorText = '', floorSub = '', shown = 0, tReady = 0, seenFloor = 0;
  renderer.setAnimationLoop((t, frame) => {
   try {
    const dt = clock.getDelta(); if (mixer) mixer.update(dt);
    if (!frame) return;
    if (frames++ === 0) step('frames ok');
    // quick floor points (found long before the phone recognises the whole floor, e.g. on shiny tiles)
    if (frames === 60 && viewerRef && !noPoints && !pointAskedAt) {
      pointAskedAt = performance.now();
      session.requestHitTestSource({ space: viewerRef, entityTypes: ['point'] }).then(src => { pointSource = src; step('points on'); }).catch(e => step('points off: ' + e.message));
    }
    const vp = frame.getViewerPose(ref);
    if (!t0) t0 = t;
    if (vp) { const cp = vp.transform.position; if (lastCam) path += Math.min(0.2, Math.hypot(cp.x - lastCam.x, cp.y - lastCam.y, cp.z - lastCam.z)); lastCam = { x: cp.x, y: cp.y, z: cp.z }; }
    const mature = path > MIN_PATH && t - t0 > MIN_TIME;
    let hits = hitSource ? frame.getHitTestResults(hitSource) : [], isPoint = false;
    if (!hits.length && pointSource) { hits = frame.getHitTestResults(pointSource); isPoint = hits.length > 0; }
    lastHit = null;
    if (vp && hits.length) {
      const pose = hits[0].getPose(ref);
      const p = pose.transform.position, q = pose.transform.orientation;
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
      const drop = vp.transform.position.y - p.y;
      const horiz = Math.hypot(vp.transform.position.x - p.x, vp.transform.position.z - p.z);
      // a quick point has no reliable surface direction, so it must pass stricter height and steadiness checks
      const flat = isPoint || up.y > 0.9;
      const plausible = isPoint ? drop > 0.9 && drop < 1.8 && horiz < 4 : drop > MIN_DROP && drop < MAX_DROP && horiz < 6;
      if (flat) { hist.push({ t, y: p.y }); while (hist.length && t - hist[0].t > HOLD_MS) hist.shift(); }
      const ys = hist.map(h => h.y), spread = ys.length ? Math.max(...ys) - Math.min(...ys) : 1;
      const steady = hist.length > 10 && t - hist[0].t > HOLD_MS * 0.9 && spread < (isPoint ? 0.03 : TOL) && (!isPoint || t - hist[0].t > HOLD_MS * 0.9);
      const ok = flat && plausible && steady && mature;
      if (flat && !plausible) rejectedDrop = drop;
      lastHit = { hit: hits[0], pose, ok, isPoint };
      if (!placed) {
        reticle.visible = flat && plausible;
        if (isPoint) reticle.matrix.makeTranslation(p.x, p.y, p.z); else reticle.matrix.fromArray(pose.transform.matrix);
        reticle.material.color.set(ok || (steady && plausible) ? 0xDDF315 : 0xffffff);
        reticle.material.opacity = 0.65 + 0.3 * Math.sin(t / 220);
        if (ok) { if (!stableSince) stableSince = t; if (t - stableSince > 300 && ready) place(hits[0], pose); }
        else stableSince = 0;
        const fSteady = flat && plausible && hist.length ? Math.min(1, (t - hist[0].t) / HOLD_MS) * (spread < TOL ? 1 : 0.4) : 0;
        const fMove = Math.min(1, path / MIN_PATH) * Math.min(1, (t - t0) / MIN_TIME);
        floorFrac = ok ? 1 : 0.5 * fSteady + 0.5 * fMove;
        floorText = ok ? 'Placing…' : 'Point at the floor \u{1F447}';
        floorSub = ok ? '' : fMove < 1 ? 'move your phone slowly' : 'hold still';
      }
    } else if (!placed) { reticle.visible = false; stableSince = 0; floorFrac = 0.5 * Math.min(1, path / MIN_PATH) * Math.min(1, (t - t0) / MIN_TIME); floorText = 'Point at the floor \u{1F447}'; floorSub = 'move your phone slowly'; }
    // after placement: if the phone keeps seeing a steady floor lower than where the model stands (e.g. it first took a sofa
    // or a wrong early estimate), move the model down onto it; small upward refinements are followed too
    if (placed && lastHit && !lastHit.isPoint && floorY !== null && vp) {
      const hy = lastHit.pose.transform.position.y, d = vp.transform.position.y - hy;
      const q2 = lastHit.pose.transform.orientation; const upy = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(q2.x, q2.y, q2.z, q2.w)).y;
      if (upy > 0.9 && d > MIN_DROP && d < MAX_DROP && Math.abs(hy - floorY) > 0.04 && (hy < floorY || hy - floorY < (placedFrom === 'point' ? 0.3 : 0.12))) {
        if (!lowerSince || Math.abs(hy - lowerY) > TOL) { lowerSince = t; lowerY = hy; }
        else if (t - lowerSince > 900) { floorY = hy; lowerSince = 0; if (anchor) { try { anchor.delete(); } catch {} anchor = null; } log('floor corrected to drop ' + d.toFixed(2)); }
      } else if (Math.abs(hy - floorY) <= 0.04) lowerSince = 0;
    }
    if (placed && floorY !== null && !anchor) holder.position.y += (floorY - holder.position.y) * 0.15;
    if (!placed) {
      const d = dl[opts.src] || 0;
      hud.floor(ready);
      let target;
      if (!ready) target = 0.25 * d;
      else {
        if (!tReady) tReady = t;
        if (lastHit && floorFrac > 0.12 && !seenFloor) seenFloor = t;           // the phone has found a floor surface
        const wait = 0.45 * (1 - Math.exp(-(t - tReady) / 6000));             // eases towards 70% while searching
        target = seenFloor ? Math.max(0.7, 0.7 + 0.3 * floorFrac) : 0.25 + wait;
      }
      shown = Math.min(0.99, Math.max(shown, target));                         // never goes backwards
      hud.set(shown, ready ? floorText : 'Loading the model…', ready ? floorSub : '');
    }
    // follow ARCore's corrections of the floor through the anchor
    if (placed && anchor && anchor.anchorSpace) {
      const ap = frame.getPose(anchor.anchorSpace, ref);
      if (ap) { holder.position.set(ap.transform.position.x, ap.transform.position.y, ap.transform.position.z); floorY = ap.transform.position.y; }
    }
    renderer.render(scene, camera);
   } catch (e) { if (!loopErr) { loopErr = true; step('ERR loop: ' + e.message); } }
  });

  const end = () => {
    ended = true;
    if (pointAskedAt && !placed && performance.now() - pointAskedAt < 3000) { try { localStorage.setItem('skyn_nopoints', '1'); } catch {} log('points disabled on this phone'); }
    renderer.setAnimationLoop(null);
    try { hitSource.cancel(); } catch {}
    try { pointSource && pointSource.cancel(); } catch {}
    renderer.dispose();
    hud.remove();
    if (ov) { ov.style.display = 'none'; ov.removeEventListener('touchstart', down); ov.removeEventListener('touchmove', move); ov.removeEventListener('touchend', up); ov.removeEventListener('touchcancel', up); }
    log('session ended' + (rejectedDrop ? '; last rejected floor drop ' + rejectedDrop.toFixed(2) + ' m' : ''));
    opts.onEnd && opts.onEnd();
  };
  session.addEventListener('end', end);
  return session;
}
