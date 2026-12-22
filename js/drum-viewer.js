// 3D flash-drum viewer for the APEX case study (ADR-004 Part B).
// script.js loads this module only when a visitor presses "View the flash drum in 3D", so the home page
// never downloads Three.js otherwise. The vessel is a generic vertical two-phase separator built from code:
// illustrative geometry, not a specific vessel, not to scale, and nothing here is simulated.
// The level slider only moves the drawn liquid surface.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector2, Vector3, Plane, Raycaster, Spherical,
  LatheGeometry, CylinderGeometry, SphereGeometry, BoxGeometry, PlaneGeometry,
  MeshStandardMaterial, MeshBasicMaterial, HemisphereLight, DirectionalLight, CanvasTexture,
  PMREMGenerator, BackSide, DoubleSide, ACESFilmicToneMapping, SRGBColorSpace, RepeatWrapping,
  OrbitControls, RoomEnvironment,
} from './lib/three-drum.min.js';

// ---------- geometry (arbitrary units; shell ID 1.2, tangent-to-tangent 3.0, 2:1 semi-elliptical heads) ----------
const R = 0.6;
const Y_TOP = 1.5, Y_BOT = -1.5, HEAD = R / 2;
const Y_MAX = Y_TOP + HEAD, Y_MIN = Y_BOT - HEAD;
const FLOOR = Y_BOT - 1.25;
const INLET_Y = 0.55, PAD_Y = 1.22, TAP_LO = -1.2, TAP_HI = 0.3;
const LEVEL_MIN = 20, LEVEL_MAX = 55, LEVEL_START = 50; // % of overall vessel height, kept below the inlet

const PARTS = [
  { key: 'inlet', name: 'Feed inlet nozzle', at: [-R - 0.45, INLET_Y, 0],
    info: 'Two-phase feed enters the drum here, above the liquid surface.' },
  { key: 'diverter', name: 'Inlet diverter', internal: true, at: [-R + 0.3, INLET_Y + 0.05, 0],
    info: 'A half-pipe deflector that breaks the feed momentum so vapor and liquid start separating by gravity instead of re-mixing.' },
  { key: 'mist', name: 'Mist eliminator pad', internal: true, at: [0.15, PAD_Y + 0.08, 0],
    info: 'A wire-mesh pad that catches fine droplets carried up with the vapor, so the gas leaves the drum dry.' },
  { key: 'vapor', name: 'Vapor outlet', at: [0, Y_MAX + 0.42, 0],
    info: 'Vapor leaves through the top head toward the pressure-control valve.' },
  { key: 'pt', name: 'Pressure transmitter', at: [0.34, Y_TOP + 0.62, 0],
    info: 'Measures drum pressure for the pressure control loop. In the APEX closed-loop case, pressure returns to its 17 bar setpoint within about 100 s of a +15% feed step.' },
  { key: 'lt', name: 'Level transmitter and bridle', at: [R + 0.55, (TAP_LO + TAP_HI) / 2, 0],
    info: 'An external bridle with taps above and below the normal liquid level. The transmitter reads level between the taps for the level control loop.' },
  { key: 'liquid', name: 'Liquid holdup', internal: true, at: [0.1, 0, -0.1],
    info: 'Separated liquid collects in the bottom of the drum. This holdup gives the level loop time to absorb disturbances. The slider moves the drawn surface only.' },
  { key: 'outlet', name: 'Liquid outlet', at: [R + 0.5, Y_MIN - 0.5, 0],
    info: 'Liquid leaves from the bottom head toward the level-control valve, routed out through the skirt.' },
  { key: 'skirt', name: 'Support skirt', at: [-R - 0.02, FLOOR + 0.55, 0],
    info: 'A cylindrical skirt welded to the bottom of the shell carries the drum weight down to the foundation.' },
];

const headRadius = (y) => {
  if (y > Y_TOP) return R * Math.sqrt(Math.max(0, 1 - ((y - Y_TOP) / HEAD) ** 2));
  if (y < Y_BOT) return R * Math.sqrt(Math.max(0, 1 - ((Y_BOT - y) / HEAD) ** 2));
  return R;
};

// Lathe profile of the vessel from the bottom apex upward, optionally cut off at a liquid level.
function profile(scale, yTop) {
  const pts = [];
  const steps = 20;
  for (let i = 0; i <= steps; i++) { // bottom head
    const phi = -Math.PI / 2 + (i / steps) * (Math.PI / 2);
    pts.push(new Vector2(R * Math.cos(phi) * scale, Y_BOT + HEAD * Math.sin(phi)));
  }
  for (let i = 0; i <= steps; i++) { // top head
    const phi = (i / steps) * (Math.PI / 2);
    pts.push(new Vector2(Math.max(R * Math.cos(phi) * scale, 0), Y_TOP + HEAD * Math.sin(phi)));
  }
  if (yTop === undefined) return pts;
  const cut = pts.filter((p) => p.y < yTop);
  cut.push(new Vector2(headRadius(yTop) * scale, yTop), new Vector2(0, yTop));
  return cut;
}

function hatchTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#9aa6b4'; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#5f6f84'; g.lineWidth = 2;
  for (let i = -64; i < 128; i += 8) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke();
    g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke();
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(8, 1); t.colorSpace = SRGBColorSpace;
  return t;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(15,36,64,0.38)'); grad.addColorStop(1, 'rgba(15,36,64,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

const el = (tag, attrs = {}, text) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
};

/**
 * Build the viewer inside `slot`. Throws if WebGL is unavailable.
 * Returns { dispose } so the caller can tear everything down and free GPU memory.
 */
export function mountDrumViewer(slot, { reduceMotion = false } = {}) {
  // ---------- DOM ----------
  const root = el('div', { class: 'drum3d' });
  const stage = el('div', { class: 'drum-stage' });
  const canvas = el('canvas', {
    tabindex: '0', role: 'img',
    'aria-label': 'Interactive 3D model of a vertical two-phase flash drum. Drag to rotate, scroll or pinch to zoom. With this view focused, arrow keys rotate and plus or minus zoom.',
  });
  const markers = el('div', { class: 'drum-markers' });
  stage.append(canvas, markers);

  const bar = el('div', { class: 'drum-toolbar', role: 'group', 'aria-label': '3D view controls' });
  const cutBtn = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'true' }, 'Cut-away');
  const labelBtn = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'true' }, 'Markers');
  const resetBtn = el('button', { type: 'button', class: 'chip' }, 'Reset view');
  const levelWrap = el('label', { class: 'drum-level' });
  const levelText = el('span', {}, `Liquid level ${LEVEL_START}%`);
  const level = el('input', { type: 'range', min: String(LEVEL_MIN), max: String(LEVEL_MAX), step: '1', value: String(LEVEL_START), 'aria-label': 'Liquid level, percent of vessel height (illustrative)' });
  levelWrap.append(levelText, level);
  bar.append(cutBtn, labelBtn, resetBtn, levelWrap);

  const info = el('p', { class: 'pfd-info drum-info', 'aria-live': 'polite' }, 'Select a numbered marker, or open the parts list, to see what each part does.');
  const details = el('details', { class: 'drum-parts' });
  details.append(el('summary', {}, 'All parts, as a list'));
  const list = el('ol');
  details.append(list);
  const note = el('p', { class: 'drum-note' },
    'Illustrative geometry generated in code with Three.js r188: a generic vertical flash drum, not a specific vessel and not to scale. Nothing is simulated; the slider moves only the drawn liquid surface.');
  root.append(stage, bar, info, details, note);

  // ---------- renderer (throws without WebGL; caller shows the fallback) ----------
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  slot.replaceChildren(root);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.localClippingEnabled = true;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTarget = pmrem.fromScene(room, 0.04);
  room.dispose();
  scene.environment = envTarget.texture;
  scene.add(new HemisphereLight(0xffffff, 0x8a96a3, 0.6));
  const sun = new DirectionalLight(0xffffff, 1.4);
  sun.position.set(3, 6, 4);
  scene.add(sun);

  const camera = new PerspectiveCamera(32, 1, 0.1, 100);
  const target = new Vector3(0, (FLOOR + Y_MAX + 0.45) / 2, 0);

  // Cut-away: two planes through the vessel axis remove a wedge (2 x WEDGE wide) facing the camera.
  // With clipIntersection only points behind BOTH planes are cut. Planes follow the camera every frame.
  const cutA = new Plane(new Vector3(1, 0, 0), 0), cutB = new Plane(new Vector3(-1, 0, 0), 0);
  const WEDGE = (50 * Math.PI) / 180;
  const UP = new Vector3(0, 1, 0);
  let cutOn = true;
  const OFF = 1e3; // plane constant that clips nothing, so toggling never recompiles shaders
  const isCut = (pt) => cutOn && cutA.distanceToPoint(pt) < 0 && cutB.distanceToPoint(pt) < 0;

  // Each part gets its own material clones so it can be highlighted on its own.
  const partMeshes = new Map(PARTS.map((p) => [p.key, []]));
  const mat = {
    steel: new MeshStandardMaterial({ color: 0xaeb8c3, metalness: 0.65, roughness: 0.3 }),
    inner: new MeshStandardMaterial({ color: 0x56616e, metalness: 0.1, roughness: 0.8, side: BackSide }),
    paint: new MeshStandardMaterial({ color: 0x4a5b70, metalness: 0.2, roughness: 0.6 }),
    paintInner: new MeshStandardMaterial({ color: 0x2c3a4c, metalness: 0.1, roughness: 0.85, side: BackSide }),
    flange: new MeshStandardMaterial({ color: 0xa3adb9, metalness: 0.6, roughness: 0.35 }),
    internals: new MeshStandardMaterial({ color: 0x5f6f84, metalness: 0.3, roughness: 0.6, side: DoubleSide }),
    pad: new MeshStandardMaterial({ map: hatchTexture(), metalness: 0.2, roughness: 0.9 }),
    instrument: new MeshStandardMaterial({ color: 0x1a9c8c, metalness: 0.1, roughness: 0.45 }),
    liquid: new MeshStandardMaterial({ color: 0xd99a3c, metalness: 0, roughness: 0.2, transparent: true, opacity: 0.85 }),
  };
  const add = (parent, geometry, base, { part = null, clip = false, x = 0, y = 0, z = 0, rx = 0, rz = 0 } = {}) => {
    const material = base.clone();
    material.clippingPlanes = clip ? [cutA, cutB] : null; // clone() copies planes, so point at the live ones again
    material.clipIntersection = true;
    const m = new Mesh(geometry, material);
    m.position.set(x, y, z); m.rotation.set(rx, 0, rz);
    m.userData.part = part;
    if (part) partMeshes.get(part).push(m);
    parent.add(m);
    return m;
  };

  const drum = new Group();
  scene.add(drum);
  // shell: outer skin plus a darker inner skin that shows through the cut-away
  const shellGeo = new LatheGeometry(profile(1), 72);
  add(drum, shellGeo, mat.steel, { clip: true });
  add(drum, shellGeo, mat.inner, { clip: true });
  // nozzles: horizontal along x, vertical along y
  const nozzle = (part, from, to, axis, r = 0.085) => {
    const len = Math.abs(to - from), mid = (from + to) / 2;
    const geo = new CylinderGeometry(r, r, len, 28);
    const opts = axis === 'x' ? { part, x: mid, y: 0, rz: Math.PI / 2 } : { part, x: 0, y: mid };
    return [geo, opts];
  };
  {
    const [g, o] = nozzle('inlet', -R - 0.4, -R + 0.05, 'x');
    add(drum, g, mat.steel, { ...o, y: INLET_Y });
    add(drum, new CylinderGeometry(0.15, 0.15, 0.05, 32), mat.flange, { part: 'inlet', x: -R - 0.4, y: INLET_Y, rz: Math.PI / 2 });
  }
  {
    const [g, o] = nozzle('vapor', Y_MAX - 0.03, Y_MAX + 0.33, 'y');
    add(drum, g, mat.steel, o);
    add(drum, new CylinderGeometry(0.15, 0.15, 0.05, 32), mat.flange, { part: 'vapor', y: Y_MAX + 0.33 });
  }
  // liquid outlet: down from the bottom apex, elbow, then out through the skirt
  const OUT_Y = Y_MIN - 0.5;
  add(drum, new CylinderGeometry(0.075, 0.075, 0.52, 24), mat.steel, { part: 'outlet', y: Y_MIN - 0.24 });
  add(drum, new SphereGeometry(0.075, 20, 12), mat.steel, { part: 'outlet', y: OUT_Y });
  add(drum, new CylinderGeometry(0.075, 0.075, R + 0.4, 24), mat.steel, { part: 'outlet', x: (R + 0.4) / 2, y: OUT_Y, rz: Math.PI / 2 });
  add(drum, new CylinderGeometry(0.13, 0.13, 0.05, 32), mat.flange, { part: 'outlet', x: R + 0.4, y: OUT_Y, rz: Math.PI / 2 });
  // level bridle with transmitter
  const BX = R + 0.36;
  add(drum, new CylinderGeometry(0.045, 0.045, TAP_HI - TAP_LO + 0.2, 20), mat.steel, { part: 'lt', x: BX, y: (TAP_LO + TAP_HI) / 2 });
  for (const ty of [TAP_LO, TAP_HI]) {
    add(drum, new CylinderGeometry(0.04, 0.04, 0.38, 16), mat.steel, { part: 'lt', x: R + 0.17, y: ty, rz: Math.PI / 2 });
  }
  add(drum, new BoxGeometry(0.16, 0.24, 0.16), mat.instrument, { part: 'lt', x: BX + 0.13, y: (TAP_LO + TAP_HI) / 2 });
  // pressure transmitter on the top head
  const ptY = Y_TOP + HEAD * Math.sqrt(1 - (0.34 / R) ** 2);
  add(drum, new CylinderGeometry(0.035, 0.035, 0.26, 16), mat.steel, { part: 'pt', x: 0.34, y: ptY + 0.1 });
  add(drum, new CylinderGeometry(0.09, 0.09, 0.06, 28), mat.instrument, { part: 'pt', x: 0.34, y: ptY + 0.26, rz: Math.PI / 2 });
  // skirt and base ring
  add(drum, new CylinderGeometry(R, R, Y_BOT - FLOOR, 72, 1, true), mat.paint, { part: 'skirt', clip: true, y: (Y_BOT + FLOOR) / 2 });
  add(drum, new CylinderGeometry(R, R, Y_BOT - FLOOR, 72, 1, true), mat.paintInner, { part: 'skirt', clip: true, y: (Y_BOT + FLOOR) / 2 });
  add(drum, new CylinderGeometry(R + 0.1, R + 0.1, 0.06, 72), mat.paint, { part: 'skirt', y: FLOOR + 0.03 });
  // internals (never clipped)
  add(drum, new CylinderGeometry(0.2, 0.2, 0.42, 24, 1, true, 0, Math.PI), mat.internals, { part: 'diverter', clip: false, x: -R + 0.2, y: INLET_Y });
  add(drum, new CylinderGeometry(R * 0.97, R * 0.97, 0.14, 64), mat.pad, { part: 'mist', clip: false, y: PAD_Y });
  // liquid, rebuilt when the slider moves
  const liquid = add(drum, new LatheGeometry(profile(0.975, 0), 72), mat.liquid, { part: 'liquid', clip: false });
  liquid.userData.noOcclude = true;
  // soft contact shadow instead of shadow maps
  const shadow = new Mesh(new PlaneGeometry(3.2, 3.2), new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = FLOOR - 0.001; shadow.userData.noOcclude = true;
  scene.add(shadow);

  const liquidPart = PARTS.find((p) => p.key === 'liquid');
  const setLevel = (pct) => {
    const y = Y_MIN + (pct / 100) * (Y_MAX - Y_MIN);
    liquid.geometry.dispose();
    liquid.geometry = new LatheGeometry(profile(0.975, y), 72);
    liquidPart.at = [0.12, Math.max(Y_MIN + 0.15, y - 0.3), -0.12];
    levelText.textContent = `Liquid level ${pct}%`;
  };
  setLevel(LEVEL_START);

  // ---------- markers and parts list ----------
  let active = null;
  const select = (key) => {
    active = key;
    for (const [k, meshes] of partMeshes) {
      for (const m of meshes) { m.material.emissive.setHex(k === key ? 0x1a9c8c : 0x000000); m.material.emissiveIntensity = 0.45; }
    }
    const p = PARTS.find((x) => x.key === key);
    const b = el('b', {}, `${p.name}: `);
    info.replaceChildren(b, p.info);
    markerEls.forEach((m, i) => m.classList.toggle('is-active', PARTS[i].key === key));
    controls.autoRotate = false;
    request();
  };
  const markerEls = PARTS.map((p, i) => {
    const m = el('button', { type: 'button', class: 'drum-marker', 'aria-label': p.name, title: p.name }, String(i + 1));
    m.addEventListener('click', () => select(p.key));
    markers.append(m);
    const li = el('li');
    const b = el('button', { type: 'button', class: 'drum-list-btn' }, p.name);
    b.addEventListener('click', () => select(p.key));
    li.append(b, el('span', {}, ` ${p.info}`));
    list.append(li);
    return m;
  });

  // ---------- camera and controls ----------
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(target);
  controls.enablePan = false;
  controls.enableDamping = !reduceMotion;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = Math.PI * 0.62;
  controls.autoRotate = !reduceMotion;
  controls.autoRotateSpeed = 0.9;
  // Stop the intro spin as soon as the visitor engages, so markers hold still under the pointer
  const stopSpin = () => { controls.autoRotate = false; };
  controls.addEventListener('start', stopSpin);
  stage.addEventListener('pointerenter', stopSpin);
  root.addEventListener('focusin', stopSpin);

  let fitDistance = 9, homed = false;
  const home = () => {
    const s = new Spherical(fitDistance, 1.36, 0.62);
    camera.position.setFromSpherical(s).add(target);
    controls.update();
  };
  const fit = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const needH = ((Y_MAX + 0.5 - FLOOR) / 2) * 1.12 / half;
    const needW = (R + 0.75) * 1.25 / (half * camera.aspect);
    fitDistance = Math.max(needH, needW);
    controls.minDistance = fitDistance * 0.5;
    controls.maxDistance = fitDistance * 1.6;
    if (!homed) { homed = true; home(); }
  };

  // ---------- render on demand ----------
  let raf = 0, visible = true, disposed = false;
  const ray = new Raycaster();
  const occluders = [];
  scene.traverse((o) => { if (o.isMesh && !o.userData.noOcclude) occluders.push(o); });
  const tmp = new Vector3(), dir = new Vector3();
  let showMarkers = true;

  const updateCut = () => {
    dir.set(camera.position.x - target.x, 0, camera.position.z - target.z).normalize();
    cutA.normal.copy(dir).applyAxisAngle(UP, WEDGE + Math.PI / 2);
    cutB.normal.copy(dir).applyAxisAngle(UP, -WEDGE - Math.PI / 2);
    cutA.constant = cutB.constant = cutOn ? 0 : OFF;
  };
  const placeMarkers = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    const placed = [];
    PARTS.forEach((p, i) => {
      const m = markerEls[i];
      let show = showMarkers && (!p.internal || cutOn);
      tmp.set(...p.at);
      if (show) { // hidden when solid (not cut-away) geometry sits between the camera and the part
        const dist = camera.position.distanceTo(tmp);
        ray.set(camera.position, dir.copy(tmp).sub(camera.position).normalize());
        ray.far = dist - 0.06;
        const hit = ray.intersectObjects(occluders, false).find((x) =>
          x.object.userData.part !== p.key && !(x.object.material.clippingPlanes && isCut(x.point)));
        if (hit) show = false;
      }
      tmp.project(camera);
      if (tmp.z > 1) show = false;
      m.hidden = !show;
      if (!show) return;
      let x = ((tmp.x + 1) / 2) * w, y = ((1 - tmp.y) / 2) * h;
      // keep markers from stacking on each other when two parts line up with the camera
      for (let guard = 0; guard < 4 && placed.some(([px, py]) => Math.hypot(px - x, py - y) < 26); guard++) x += 28;
      placed.push([x, y]);
      m.style.transform = `translate(${x}px, ${y}px)`;
    });
  };
  function frame() {
    raf = 0;
    if (disposed) return;
    const moving = controls.update();
    updateCut();
    renderer.render(scene, camera);
    placeMarkers();
    if (moving || controls.autoRotate) request();
  }
  function request() { if (!raf && visible && !disposed) raf = requestAnimationFrame(frame); }
  controls.addEventListener('change', request);

  const ro = new ResizeObserver(() => { fit(); request(); });
  ro.observe(stage);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) request(); });
  io.observe(stage);

  // ---------- inputs ----------
  cutBtn.addEventListener('click', () => {
    cutOn = !cutOn; cutBtn.setAttribute('aria-pressed', String(cutOn));
    if (!cutOn && active && PARTS.find((p) => p.key === active).internal) info.append(' (Turn the cut-away back on to see it.)');
    request();
  });
  labelBtn.addEventListener('click', () => {
    showMarkers = !showMarkers; labelBtn.setAttribute('aria-pressed', String(showMarkers)); request();
  });
  resetBtn.addEventListener('click', () => { home(); request(); });
  level.addEventListener('input', () => { setLevel(+level.value); request(); });
  canvas.addEventListener('keydown', (ev) => {
    const s = new Spherical().setFromVector3(tmp.copy(camera.position).sub(target));
    const step = Math.PI / 15;
    if (ev.key === 'ArrowLeft') s.theta -= step;
    else if (ev.key === 'ArrowRight') s.theta += step;
    else if (ev.key === 'ArrowUp') s.phi = Math.max(controls.minPolarAngle, s.phi - step / 2);
    else if (ev.key === 'ArrowDown') s.phi = Math.min(controls.maxPolarAngle, s.phi + step / 2);
    else if (ev.key === '+' || ev.key === '=') s.radius = Math.max(controls.minDistance, s.radius * 0.9);
    else if (ev.key === '-' || ev.key === '_') s.radius = Math.min(controls.maxDistance, s.radius * 1.1);
    else return;
    ev.preventDefault();
    controls.autoRotate = false;
    camera.position.setFromSpherical(s).add(target);
    controls.update();
    request();
  });

  fit();
  request();

  // ---------- teardown: free every GPU resource ----------
  function dispose() {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect(); io.disconnect();
    controls.dispose();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        for (const v of Object.values(o.material)) if (v && v.isTexture) v.dispose();
        o.material.dispose();
      }
    });
    Object.values(mat).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    envTarget.dispose(); pmrem.dispose();
    renderer.dispose(); renderer.forceContextLoss();
    slot.replaceChildren();
  }
  return { dispose };
}
