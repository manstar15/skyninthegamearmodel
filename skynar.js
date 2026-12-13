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
  .skhud .lbl{margin-top:14px;color:#fff;font:600 17px/1.35 'Chakra Petch',system-ui,sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.8);direction:ltr}
  .skhint{position:absolute;left:0;right:0;bottom:44px;text-align:center;color:#fff;font:600 16px/1.3 'Chakra Petch',system-ui,sans-serif;text-shadow:0 1px 4px #000;direction:ltr;transition:opacity .6s;pointer-events:none}`;
  const el = document.createElement('div'); el.className = 'skhud';
  const C = 2 * Math.PI * 58;
  el.innerHTML = `<div class="disk"><svg viewBox="0 0 132 132"><circle class="bg" cx="66" cy="66" r="58"/><circle class="spin" cx="66" cy="66" r="58"/><circle class="fg" cx="66" cy="66" r="58" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><div class="pct"><span class="n">0%</span><span class="brand">SKYN</span></div></div><div class="lbl"></div>`;
  root.appendChild(css); root.appendChild(el);
  const fg = el.querySelector('.fg'), n = el.querySelector('.n'), lbl = el.querySelector('.lbl');
  let shown = 0, lastLbl = '';
  return {
    set(frac, text) { frac = Math.max(0, Math.min(1, frac)); if (Math.abs(frac - shown) > 0.004) { shown = frac; fg.style.strokeDashoffset = C * (1 - frac); n.textContent = Math.round(frac * 100) + '%'; }
      if (text !== lastLbl) { lastLbl = text; lbl.textContent = text; } },
    done(hintText) { this.set(1, ''); n.textContent = '✓'; setTimeout(() => { el.style.opacity = 0; }, 450);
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

  // reticle
  const reticle = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthTest: false }));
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
  let hitSource;
  try { const viewerSpace = await session.requestReferenceSpace('viewer'); hitSource = await session.requestHitTestSource({ space: viewerSpace }); step('5 floor-search'); }
  catch (e) { step('ERR hit-test: ' + e.message); say('Something went wrong: ' + e.message); }
  log('session started; dom-overlay=' + !!session.domOverlayState + ' anchors=' + ('createAnchor' in (XRHitTestResult.prototype || {})));

  // floor validation state
  const hist = []; // {t, y, drop}
  let placed = false, anchor = null, lastHit = null, stableSince = 0, yaw = 0, rejectedDrop = 0;
  const MIN_DROP = 0.5, MAX_DROP = 2.1, HOLD_MS = 1000, TOL = 0.05;

  const place = (hit, pose) => {
    holder.position.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z);
    const cam = renderer.xr.getCamera();
    const c = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    yaw = Math.atan2(c.x - holder.position.x, c.z - holder.position.z);
    holder.rotation.set(0, yaw, 0); holder.visible = true; placed = true; reticle.visible = false;
    if (anchor) { try { anchor.delete(); } catch {} anchor = null; }
    if (hit.createAnchor) hit.createAnchor().then(a => { anchor = a; }).catch(() => {});
    hud.done('Drag to turn it \u00b7 tap the floor to move it'); say(''); log('placed at drop ' + (c.y - holder.position.y).toFixed(2) + ' m');
  };

  // gestures through the overlay: tap = move here (when floor valid), drag = rotate
  let dragX = null, moved = false;
  const ov = opts.overlay;
  const down = (e) => { if (e.target.closest && e.target.closest('button')) return; dragX = e.touches ? e.touches[0].clientX : e.clientX; moved = false; };
  const move = (e) => { if (dragX === null || !placed) return; const x = e.touches ? e.touches[0].clientX : e.clientX; const dx = x - dragX;
    if (Math.abs(dx) > 4) moved = true; yaw += dx * 0.012; holder.rotation.y = yaw; dragX = x; };
  const up = () => { if (dragX !== null && !moved && ready && lastHit && lastHit.ok) place(lastHit.hit, lastHit.pose); dragX = null; };
  if (ov) { ov.addEventListener('touchstart', down, { passive: true }); ov.addEventListener('touchmove', move, { passive: true }); ov.addEventListener('touchend', up); }

  const clock = new THREE.Clock(); let loopErr = false, floorFrac = 0, floorText = '';
  renderer.setAnimationLoop((t, frame) => {
   try {
    const dt = clock.getDelta(); if (mixer) mixer.update(dt);
    if (!frame) return;
    if (frames++ === 0) step('frames ok');
    const vp = frame.getViewerPose(ref);
    const hits = hitSource ? frame.getHitTestResults(hitSource) : [];
    lastHit = null;
    if (vp && hits.length) {
      const pose = hits[0].getPose(ref);
      const p = pose.transform.position, q = pose.transform.orientation;
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
      const drop = vp.transform.position.y - p.y;
      const horiz = Math.hypot(vp.transform.position.x - p.x, vp.transform.position.z - p.z);
      const flat = up.y > 0.9, plausible = drop > MIN_DROP && drop < MAX_DROP && horiz < 6;
      if (flat) { hist.push({ t, y: p.y }); while (hist.length && t - hist[0].t > HOLD_MS) hist.shift(); }
      const ys = hist.map(h => h.y), spread = ys.length ? Math.max(...ys) - Math.min(...ys) : 1;
      const steady = hist.length > 10 && t - hist[0].t > HOLD_MS * 0.9 && spread < TOL;
      const ok = flat && plausible && steady;
      if (flat && !plausible) rejectedDrop = drop;
      lastHit = { hit: hits[0], pose, ok };
      if (!placed) {
        reticle.visible = flat; reticle.matrix.fromArray(pose.transform.matrix);
        reticle.material.color.set(ok ? 0xDDF315 : 0xffffff);
        if (ok) { if (!stableSince) stableSince = t; if (t - stableSince > 300 && ready) place(hits[0], pose); }
        else stableSince = 0;
        floorFrac = ok ? 1 : (flat && plausible && hist.length ? 0.15 + 0.75 * Math.min(1, (t - hist[0].t) / HOLD_MS) * (spread < TOL ? 1 : 0.4) : (flat ? 0.1 : 0));
        floorText = ok ? 'Placing…' : flat && plausible ? 'Measuring the floor… hold steady' : 'Move your phone slowly, keep the floor in the middle';
      }
    } else if (!placed) { reticle.visible = false; stableSince = 0; floorFrac = 0; floorText = 'Move your phone slowly, keep the floor in the middle'; }
    if (!placed) {
      const d = dl[opts.src] || 0;
      if (!ready) hud.set(0.6 * d + 0.4 * floorFrac, 'Loading the model…');
      else hud.set(0.6 + 0.4 * floorFrac, floorText);
    }
    // follow ARCore's corrections of the floor through the anchor
    if (placed && anchor && anchor.anchorSpace) {
      const ap = frame.getPose(anchor.anchorSpace, ref);
      if (ap) holder.position.set(ap.transform.position.x, ap.transform.position.y, ap.transform.position.z);
    }
    renderer.render(scene, camera);
   } catch (e) { if (!loopErr) { loopErr = true; step('ERR loop: ' + e.message); } }
  });

  const end = () => {
    ended = true;
    renderer.setAnimationLoop(null);
    try { hitSource.cancel(); } catch {}
    renderer.dispose();
    hud.remove();
    if (ov) { ov.style.display = 'none'; ov.removeEventListener('touchstart', down); ov.removeEventListener('touchmove', move); ov.removeEventListener('touchend', up); }
    log('session ended' + (rejectedDrop ? '; last rejected floor drop ' + rejectedDrop.toFixed(2) + ' m' : ''));
    opts.onEnd && opts.onEnd();
  };
  session.addEventListener('end', end);
  return session;
}
