import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createVehicle } from './vehicle.js';

// ---------- Renderer / Scene / Camera ----------
const container = document.getElementById('app');
const LITE = new URLSearchParams(location.search).has('lite');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !LITE;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

// Global size multiplier for the kart track (positions, colliders and visuals
// all derive from it). Bump it to make the whole circuit bigger.
const TRACK_SCALE = 2;

// --- Chunked track rendering ---
// Only cells near the car, or inside a forward cone ahead of it, stay visible.
// Huge meshes (terrain, enormous buildings) always render. Distances are in
// scaled world units. CHUNK_NEAR is always rendered regardless of direction;
// CHUNK_FAR is rendered only in a cone ahead of the driver.
const CHUNK_SIZE = 90;
const CHUNK_NEAR = 100;
const CHUNK_FAR = 300;
const CHUNK_HYSTERESIS = 30;             // added before a visible chunk hides
const CONE_HALF_ANGLE = THREE.MathUtils.degToRad(65); // render cone half-angle ahead

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec9e8);
scene.fog = new THREE.Fog(0x8ec9e8, CHUNK_NEAR * 0.9, CHUNK_FAR + 40);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 750);
camera.position.set(8, 4, 8);

// Environment map for PBR reflections (car paint, glass, chrome)
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// ---------- Lights ----------
const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
sun.position.set(60, 90, 40);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 260;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);
scene.add(sun.target);

const hemi = new THREE.HemisphereLight(0xbfdcff, 0x3f5233, 0.85);
scene.add(hemi);

// ---------- Loading ----------
const fill = document.getElementById('fill');
const pct = document.getElementById('pct');
const loaderEl = document.getElementById('loader');
const manager = new THREE.LoadingManager();
manager.onProgress = (_url, loaded, total) => {
  const p = total ? Math.round((loaded / total) * 100) : 0;
  fill.style.width = p + '%';
  pct.textContent = `LOADING ${p}%`;
};

const gltfLoader = new GLTFLoader(manager);
const loadGLTF = (url) =>
  new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

const fitShadowTo = (obj, radius = 30) => {
  // One-time setup: fix the ortho bounds. Afterwards the per-frame follow only
  // moves the light — no Box3 recomputation over the whole car each frame.
  const box = new THREE.Box3().setFromObject(obj);
  const center = box.getCenter(new THREE.Vector3());
  sun.target.position.copy(center);
  sun.position.set(center.x + 60, center.y + 90, center.z + 40);
  const c = sun.shadow.camera;
  c.left = -radius; c.right = radius; c.top = radius; c.bottom = -radius;
  c.updateProjectionMatrix();
};
const sunFollowTarget = new THREE.Vector3();
function followSun(carPos) {
  // Cheap per-frame version: window for shadows travels with the car.
  sunFollowTarget.set(carPos.x, carPos.y + 0.9, carPos.z);
  sun.target.position.copy(sunFollowTarget);
  sun.position.set(carPos.x + 60, carPos.y + 90, carPos.z + 40);
}

// --- Chunk visibility for the track ---
// Visible rules: cells whose bounds are within CHUNK_NEAR of the car always render;
// cells within CHUNK_FAR render only inside a forward cone in the driver's facing
// direction. Hysteresis avoids rapid show/hide flicker at the boundary.
const coneCos = Math.cos(CONE_HALF_ANGLE);
const chunkFwd = new THREE.Vector3();
const chunkCenter = new THREE.Vector3();
function updateTrackChunks() {
  if (!car || !trackChunkList) return;
  car.updateMatrixWorld(true);
  chunkFwd.set(0, 0, 1).applyQuaternion(car.getWorldQuaternion(chunkQuat));
  for (const cell of trackChunkList) {
    if (cell.always) continue; // terrain & other giants — always visible
    const was = cell.visible;
    const nearR = CHUNK_NEAR + (was ? CHUNK_HYSTERESIS : 0);
    const farR = CHUNK_FAR + (was ? CHUNK_HYSTERESIS : 0);
    let show = cell.box.distanceToPoint(car.position) <= nearR;
    if (!show) {
      cell.box.getCenter(chunkCenter);
      const dx = chunkCenter.x - car.position.x;
      const dz = chunkCenter.z - car.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq <= farR * farR) {
        const inv = distSq > 1e-6 ? 1 / Math.sqrt(distSq) : 1;
        show = (dx * chunkFwd.x + dz * chunkFwd.z) * inv > coneCos;
      }
    }
    if (show !== cell.visible) {
      cell.visible = show;
      for (const m of cell.meshes) m.visible = show;
    }
  }
}
const chunkQuat = new THREE.Quaternion();
let trackChunkList = null;

// ---------- Car interior builder ----------
function buildBucketSeat({ fabric = 0x1a1a1e, accent = 0xd2202f } = {}) {
  const seat = new THREE.Group();
  const fabricMat = new THREE.MeshStandardMaterial({ color: fabric, roughness: 0.95, metalness: 0.0 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.7, metalness: 0.05 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.52), fabricMat);
  base.position.y = 0.07;
  seat.add(base);

  // side bolsters on the base
  for (const s of [-1, 1]) {
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.5), fabricMat);
    bolster.position.set(s * 0.24, 0.17, 0);
    seat.add(bolster);
  }

  // backrest, reclined slightly
  const back = new THREE.Group();
  const backMain = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.72, 0.13), fabricMat);
  backMain.position.y = 0.36;
  back.add(backMain);

  // backrest side bolsters
  for (const s of [-1, 1]) {
    const sb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.6, 0.16), fabricMat);
    sb.position.set(s * 0.22, 0.36, 0.015);
    back.add(sb);
  }
  // headrest
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.12), fabricMat);
  head.position.y = 0.76;
  back.add(head);
  // accent center stripe (rally style)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.012), accentMat);
  stripe.position.set(0, 0.36, 0.071);
  back.add(stripe);

  back.position.set(0, 0.14, 0.26);
  back.rotation.x = -0.22; // recline
  seat.add(back);

  seat.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return seat;
}

function buildSteeringWheel() {
  const wheel = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.55, metalness: 0.15 });
  const spokeMat = new THREE.MeshStandardMaterial({ color: 0x8f9298, roughness: 0.3, metalness: 0.9 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.5, metalness: 0.4 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xffcf3f, roughness: 0.4, metalness: 0.2, emissive: 0x2a2200 });

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.024, 16, 48), rimMat);
  wheel.add(rim);

  // three spokes
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.165, 0.02), spokeMat);
    const angle = (i * Math.PI * 2) / 3 + Math.PI / 6; // 30°, 150°, 270° — Mercedes-star layout
    spoke.position.set(Math.cos(angle) * 0.1, Math.sin(angle) * 0.1, 0);
    spoke.rotation.z = angle - Math.PI / 2;
    wheel.add(spoke);
  }

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 24), hubMat);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);

  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.056, 18), accentMat);
  horn.rotation.x = Math.PI / 2;
  horn.position.z = -0.004;
  wheel.add(horn);

  wheel.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  return wheel;
}

function buildDashboard() {
  const dash = new THREE.Group();
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x232326, roughness: 0.9, metalness: 0.05 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0x2e2e33, roughness: 0.75, metalness: 0.05 });

  const main = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.42), dashMat);
  main.position.y = 0;
  dash.add(main);

  const top = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.46), topMat);
  top.position.y = 0.135;
  dash.add(top);

  // gauge cluster hood in front of driver
  const cluster = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.18), topMat);
  cluster.position.set(0.38, 0.17, 0.02);
  dash.add(cluster);

  // simple gauge faces (emissive so they read in first person) — face the driver (-Z)
  const gaugeMat = new THREE.MeshStandardMaterial({
    color: 0x0a0a0a, emissive: 0x3a4a5a, emissiveIntensity: 0.9, roughness: 0.4,
  });
  for (const dx of [-0.09, 0.09]) {
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.012, 24), gaugeMat);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(0.38 + dx, 0.17, -0.115);
    dash.add(gauge);
  }

  // center vents — face the driver (-Z)
  const ventMat = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.6 });
  for (const dx of [-0.06, 0.06]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.01), ventMat);
    vent.position.set(dx, 0.02, -0.213);
    dash.add(vent);
  }

  return dash;
}

function buildInterior(carBox) {
  // Car model space: front of car is +Z, up is +Y (confirmed by inspecting the model).
  const size = carBox.getSize(new THREE.Vector3());
  const min = carBox.min;
  const interior = new THREE.Group();
  interior.name = 'Interior';

  const width = size.x;
  const at = (fz, fy) => new THREE.Vector3(0, min.y + size.y * fy, min.z + size.z * fz);

  const floorY = min.y + size.y * 0.18;

  // --- Floor pan: hides the see-through gap under the cabin ---
  const panMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.95 });
  const pan = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.06, size.z * 0.68), panMat);
  const panCenter = at(0.42, 0);
  pan.position.set(0, floorY - 0.03, panCenter.z);
  interior.add(pan);

  const dashPos = at(0.66, 0);  // under the windshield base
  const seatPos = at(0.385, 0); // front seat row
  const wheelPos = at(0.575, 0);

  // --- Dashboard ---
  const dash = buildDashboard();
  dash.position.set(0, floorY + 0.45, dashPos.z);
  interior.add(dash);

  // --- Steering wheel + column (left-hand drive) ---
  const driverX = width * 0.19; // left side of the car (US/Canada)
  const wheel = buildSteeringWheel();
  wheel.position.set(driverX, floorY + 0.56, wheelPos.z);
  wheel.rotation.x = 0.42; // tilt top toward the dash, bottom toward driver
  interior.add(wheel);

  const columnMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3f, roughness: 0.4, metalness: 0.6 });
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.42, 16), columnMat);
  column.position.set(driverX, floorY + 0.63, wheelPos.z + 0.16);
  column.rotation.x = Math.PI / 2 - 0.42;
  interior.add(column);

  // --- Bucket seats (driver + co-driver) ---
  const seatY = floorY + 0.02;
  for (const s of [-1, 1]) {
    const seat = buildBucketSeat({ accent: 0xd2202f });
    seat.position.set(s * width * 0.19, seatY, seatPos.z);
    // seat local forward is -Z; car front is +Z, so rotate to face +Z
    seat.rotation.y = Math.PI;
    interior.add(seat);
  }

  // --- Transmission tunnel ---
  const tunnelMat = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.85 });
  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 1.4), tunnelMat);
  tunnel.position.set(0, floorY + 0.11, (dashPos.z + seatPos.z) / 2 - 0.1);
  interior.add(tunnel);

  // --- Simple shifter ---
  const shifterZ = (dashPos.z + seatPos.z) / 2 + 0.15;
  const shifterBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.034, 0.05, 14),
    new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 })
  );
  shifterBase.position.set(0, floorY + 0.245, shifterZ);
  interior.add(shifterBase);
  const lever = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, 0.16, 10),
    new THREE.MeshStandardMaterial({ color: 0xb8b8bd, roughness: 0.25, metalness: 0.9 })
  );
  lever.position.set(0, floorY + 0.33, shifterZ);
  lever.rotation.x = 0.18;
  interior.add(lever);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.35 })
  );
  knob.position.set(0, floorY + 0.41, shifterZ + 0.016);
  interior.add(knob);

  // --- Soft interior dome light so the cabin reads in first person ---
  const dome = new THREE.PointLight(0xfff4e0, 2.2, 2.6, 1.8);
  dome.position.set(0, floorY + 1.15, (dashPos.z + seatPos.z) / 2);
  interior.add(dome);

  interior.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });

  // Driver eye position in raw car-local units (used by first-person camera)
  const headLocal = new THREE.Vector3(driverX, floorY + 1.18, seatPos.z + 0.1);

  return { group: interior, headLocal };
}

// ---------- Main ----------
let car = null;
let carMixer = null;
let vehicle = null;
const prevCarPos = new THREE.Vector3();
const carDelta = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const carForwardYaw = new THREE.Vector3();
const camOffset = new THREE.Vector3();
const yawQuat = new THREE.Quaternion();
let prevCarYaw = null; // null = camera not yet synced to car heading (e.g. just switched to 3rd person)
const clock = new THREE.Clock();
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.minDistance = 1.5;
controls.maxDistance = 25;

let cameraMode = 'third'; // 'third' | 'first'
let firstPersonYaw = 0;
let firstPersonPitch = 0;
const carHeadLocal = new THREE.Vector3();

const btnThird = document.getElementById('btnThird');
const btnFirst = document.getElementById('btnFirst');
const speedVal = document.getElementById('speedVal');
const gearVal = document.getElementById('gearVal');
const skidVal = document.getElementById('skidVal');
const hbEl = document.getElementById('hb');
const hudCache = { speed: '', gear: '', skid: null, hb: null };
function updateSpeedo(v) {
  // Only touch the DOM when something actually changed (text writes force layout)
  const s = String(Math.round(v.speedKmh));
  if (s !== hudCache.speed) { hudCache.speed = s; speedVal.textContent = s; }
  const g = String(v.gearLabel);
  if (g !== hudCache.gear) { hudCache.gear = g; gearVal.textContent = g; }
  const skid = !!v.skid;
  if (skid !== hudCache.skid) { hudCache.skid = skid; skidVal.classList.toggle('on', skid); }
  const hb = !!v.handbrake;
  if (hb !== hudCache.hb) { hudCache.hb = hb; hbEl.classList.toggle('on', hb); }
}

function setCameraMode(mode) {
  cameraMode = mode;
  btnThird.classList.toggle('active', mode === 'third');
  btnFirst.classList.toggle('active', mode === 'first');
  controls.enabled = mode === 'third';
  if (mode === 'first') {
    firstPersonYaw = 0;
    firstPersonPitch = 0;
  } else if (car) {
    // snap the chase camera in behind the car
    const back = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion);
    controls.target.copy(car.position).add(new THREE.Vector3(0, 0.9, 0));
    camera.position.copy(car.position).addScaledVector(back, 3.6).add(new THREE.Vector3(0, 1.1, 0));
    controls.update();
  }
}
btnThird.addEventListener('click', () => setCameraMode('third'));
btnFirst.addEventListener('click', () => setCameraMode('first'));
window.addEventListener('keydown', (e) => {
  if (e.key === 'c' || e.key === 'C') setCameraMode(cameraMode === 'third' ? 'first' : 'third');
  if (e.key === '1') setCameraMode('third');
  if (e.key === '2') setCameraMode('first');
});

// Drag-to-look in first person
let dragging = false;
let lastX = 0, lastY = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (cameraMode !== 'first') return;
  dragging = true; lastX = e.clientX; lastY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!dragging || cameraMode !== 'first') return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  firstPersonYaw -= dx * 0.0045;
  firstPersonPitch -= dy * 0.0038;
  const lim = Math.PI / 3;
  firstPersonYaw = THREE.MathUtils.clamp(firstPersonYaw, -lim, lim);
  firstPersonPitch = THREE.MathUtils.clamp(firstPersonPitch, -0.9, 0.9);
});
window.addEventListener('pointerup', () => { dragging = false; });

async function init() {
  const [trackGltf, carGltf] = await Promise.all([
    loadGLTF('/Models/Race Track 1/scene.gltf'),
    loadGLTF('/Models/evo_rally_car/scene.gltf'),
  ]);

  // --- Track ---
  const track = trackGltf.scene;
  track.scale.setScalar(TRACK_SCALE);
  track.updateMatrixWorld(true);
  track.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      // Make foliage/fence textures use alpha properly if they carry it
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.map && m.map.image && m.map.image.width) {
          // keep color space correct for base color textures
          m.map.colorSpace = THREE.SRGBColorSpace;
        }
        m.needsUpdate = true;
      }
    }
  });
  // The raw `track` object graph stays alive (physics colliders are built from it)
  // but is NOT added to the scene — the merged render group below replaces it.
  track.updateMatrixWorld(true);

  const trackBox = new THREE.Box3().setFromObject(track);
  const trackSize = trackBox.getSize(new THREE.Vector3());
  const trackCenter = trackBox.getCenter(new THREE.Vector3());
  console.log('track bbox size', JSON.stringify(trackSize), 'center', JSON.stringify(trackCenter), 'min', JSON.stringify(trackBox.min), 'max', JSON.stringify(trackBox.max));

  // --- Build a merged, chunk-culled renderable track ---
  // ~1300 individual meshes are baked into world space and merged per
  // (grid cell x material x attribute signature) into single meshes, collapsing
  // thousands of draw calls into a few dozen. The merged cells are what
  // updateTrackChunks() toggles.
  const trackRender = new THREE.Group();
  trackRender.name = 'TrackRender';
  const trackChunks = [];
  {
    const buckets = new Map();
    const giantEntries = [];
    const tmpBox = new THREE.Box3();
    const tmpSize = new THREE.Vector3();
    const tmpCenter = new THREE.Vector3();
    track.traverse((o) => {
      if (!o.isMesh) return;
      tmpBox.setFromObject(o);
      if (tmpBox.isEmpty()) return;
      tmpBox.getSize(tmpSize);
      if (tmpSize.x > CHUNK_SIZE * 2.5 || tmpSize.z > CHUNK_SIZE * 2.5 || tmpSize.y > CHUNK_SIZE * 2.5) {
        giantEntries.push({ mesh: o, box: tmpBox.clone() });
        return;
      }
      tmpBox.getCenter(tmpCenter);
      const cx = Math.floor(tmpCenter.x / CHUNK_SIZE);
      const cz = Math.floor(tmpCenter.z / CHUNK_SIZE);
      const attrs = o.geometry?.attributes ? Object.keys(o.geometry.attributes).sort().join(',') : '';
      const key = `${cx},${cz}|${o.material?.uuid ?? 'no-material'}|${attrs}`;
      if (!buckets.has(key)) buckets.set(key, { cell: `${cx},${cz}`, material: o.material, meshes: [], box: new THREE.Box3() });
      const b = buckets.get(key);
      b.meshes.push(o);
      b.box.union(tmpBox);
    });

    const entries = [];
    let mergedCount = 0;
    let fallbackCount = 0;
    for (const bucket of buckets.values()) {
      // bake world transforms into cloned geometries; merge only compatible ones
      const srcMeshes = bucket.meshes;
      const attrs0 = new Set(srcMeshes[0].geometry?.attributes ? Object.keys(srcMeshes[0].geometry.attributes) : []);
      const indexed0 = !!srcMeshes[0].geometry?.index;
      const baked = [];
      let compatible = true;
      for (const src of srcMeshes) {
        const g = src.geometry.clone().applyMatrix4(src.matrixWorld);
        const attrs = g.attributes ? Object.keys(g.attributes).sort().join(',') : '';
        const attrsSorted = [...attrs0].sort().join(',');
        if (attrs !== attrsSorted || (!!g.index) !== indexed0) compatible = false;
        baked.push(g);
      }
      let mergedGeo = null;
      if (compatible && baked.length) {
        try { mergedGeo = mergeGeometries(baked, false); } catch (err) { console.warn('track merge failed for cell', bucket.cell, err); }
      }
      if (mergedGeo) {
        const mesh = new THREE.Mesh(mergedGeo, bucket.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;
        mesh.userData.cellKey = bucket.cell;
        trackRender.add(mesh);
        entries.push({ cell: bucket.cell, meshes: [mesh], box: bucket.box });
        mergedCount++;
      } else {
        for (let i = 0; i < srcMeshes.length; i++) {
          const src = srcMeshes[i];
          const wb = new THREE.Box3().setFromObject(src);
          src.updateMatrix(); // compose local TRS before freezing
          src.matrixAutoUpdate = false;
          trackRender.add(src);
          entries.push({ cell: bucket.cell, meshes: [src], box: wb });
          fallbackCount++;
        }
        for (const g of baked) g.dispose();
      }
    }
    // Giant meshes (terrain etc.) go in as always-visible one-mesh cells
    for (const g of giantEntries) {
      const mesh = g.mesh;
      mesh.updateMatrix(); // compose local TRS before freezing
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = false; // spans the whole map — useless in the car's shadow window
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      trackRender.add(mesh);
      entries.push({ cell: `giant_${giantEntries.indexOf(g)}`, meshes: [mesh], box: g.box, always: true });
    }

    // Group per-cell meshes; cell box = union of member boxes
    const byCell = new Map();
    for (const entry of entries) {
      if (entry.always) {
        trackChunks.push({ box: entry.box, meshes: entry.meshes, visible: true, always: true });
        continue;
      }
      if (!byCell.has(entry.cell)) byCell.set(entry.cell, { box: new THREE.Box3(), meshes: [], visible: true, always: false });
      const c = byCell.get(entry.cell);
      c.box.union(entry.box);
      c.meshes.push(...entry.meshes);
    }
    for (const c of byCell.values()) trackChunks.push(c);
    trackRender.traverse((o) => { if (o.isMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
    console.log(`render: ${trackChunks.length} chunks (${mergedCount} merged meshes, ${fallbackCount} kept separate, ${giantEntries.length} always-visible)`);
  }
  scene.add(trackRender);
  trackChunkList = trackChunks;

  // Huge ground disc under everything so the horizon doesn't end at the grass edge
  // (radius stays inside the fog wall, so it blends seamlessly into the sky)
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(CHUNK_FAR + 60, 48),
    new THREE.MeshStandardMaterial({ color: 0x6f8f43, roughness: 1.0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(trackCenter.x, trackBox.min.y - 0.05, trackCenter.z);
  ground.receiveShadow = true;
  ground.updateMatrix(); // bake position/rotation into the local matrix FIRST …
  ground.matrixAutoUpdate = false; // … then freeze it (static — never recompute)
  scene.add(ground);

  // --- Car ---
  car = carGltf.scene;
  car.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
        if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        // The "windows" material ships fully opaque near-black; make it a real tinted
        // glass so the cabin is visible and you can see out in first person.
        if (m.name === 'windows') {
          m.transparent = true;
          m.opacity = 0.38;
          m.metalness = 0.1;
          m.roughness = 0.05;
          m.depthWrite = false;
          m.side = THREE.DoubleSide;
        }
        m.needsUpdate = true;
      }
    }
  });

  const carRawBox = new THREE.Box3().setFromObject(car);
  const carRawSize = carRawBox.getSize(new THREE.Vector3());
  console.log('car raw bbox size', JSON.stringify(carRawSize));

  // Raw local-space box (car at origin, unscaled) — used for interior + head placement.
  // Interior is added as a *child* of the car, so it must use raw local units.
  const carRawBox2 = carRawBox.clone();
  const carRawSize2 = carRawSize.clone();

  // --- Build interior in raw car-local coordinates ---
  const built = buildInterior(carRawBox2);
  car.add(built.group);
  carHeadLocal.copy(built.headLocal);

  // Normalize car to a realistic size if the export isn't in meters.
  const rawLength = carRawSize2.z;
  const targetLength = 2.1; // meters — car scaled down 2x
  const carScale = targetLength / rawLength;
  car.scale.setScalar(carScale);
  car.updateMatrixWorld(true);
  console.log('car raw bbox', JSON.stringify(carRawBox));
  console.log('car scaled bbox size', JSON.stringify(new THREE.Box3().setFromObject(car).getSize(new THREE.Vector3())));

  // --- Place car on the track's starting grid ---
  // Grid slot 1 (poles) sits at x≈45.2, z≈3.2 (scaled by TRACK_SCALE), right behind
  // the checkered start/finish line at (46.6, -0.9, -0.4). The line is rotated
  // ~2.4° in yaw and cars race toward world -Z (west, across the line into the circuit).
  const START_YAW = Math.PI - 0.04; // nose toward the start line, matching the grid/line tilt
  const START = { x: 45.2 * TRACK_SCALE, z: 3.2 * TRACK_SCALE };
  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  raycaster.set(new THREE.Vector3(START.x, trackBox.max.y + 50, START.z), down);
  // Prefer hitting the actual asphalt surface rather than markings/paint
  const roadMesh = track.getObjectByName('trackTRKASPH002_racetrack_0');
  const roadHits = roadMesh ? raycaster.intersectObject(roadMesh, true) : [];
  const hits = roadHits.length ? roadHits : raycaster.intersectObject(track, true);
  const groundY = hits.length ? hits[0].point.y : trackBox.min.y;
  const groundPlaneY = trackBox.min.y - 0.05; // matches the visual ground disc below
  const placement = { x: START.x, y: groundY, z: START.z, yaw: START_YAW, groundPlaneY,
    bounds: { minX: trackBox.min.x, maxX: trackBox.max.x, minZ: trackBox.min.z, maxZ: trackBox.max.z } };
  console.log('car placement', JSON.stringify(placement));

  // Sit the car on the ground (bbox-min touches the road), nose toward the start line
  const carGroundBox = new THREE.Box3().setFromObject(car);
  car.position.set(placement.x, placement.y - carGroundBox.min.y + 0.02, placement.z);
  car.rotation.y = START_YAW;
  car.updateMatrixWorld(true);

  const finalCarBox = new THREE.Box3().setFromObject(car);
  const finalCarSize = finalCarBox.getSize(new THREE.Vector3());
  console.log('car final bbox min', JSON.stringify(finalCarBox.min), 'max', JSON.stringify(finalCarBox.max));

  scene.add(car);
  fitShadowTo(car, 18);

  // --- Vehicle physics (cannon-es RaycastVehicle + custom engine) ---
  vehicle = createVehicle({ car, placement, track });
  prevCarPos.copy(car.position);

  // --- Car animation (subtle wing/flag wobble from the rig) ---
  if (carGltf.animations && carGltf.animations.length) {
    carMixer = new THREE.AnimationMixer(car);
    for (const clip of carGltf.animations) carMixer.clipAction(clip).play();
  }

  // --- Camera setup ---
  const carCenter = finalCarBox.getCenter(new THREE.Vector3());
  controls.target.copy(carCenter);
  // Start behind the car (its local -Z), wherever the car is facing
  const camBack = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion);
  camera.position.copy(carCenter).addScaledVector(camBack, 3.6).add(new THREE.Vector3(0, 1.1, 0));
  controls.update();

  // --- Done loading ---
  // Optional debug hook: http://host/?debug=1 exposes scene objects on window.__debug
  if (new URLSearchParams(location.search).has('debug')) {
    window.__debug = { camera, controls, car, track, scene, setCameraMode, vehicle,
      updateTrackChunks, trackChunkList: () => trackChunkList,
      renderer,
      carCenter: finalCarBox.getCenter(new THREE.Vector3()).toArray(),
      carSize: finalCarSize.toArray() };
  }
  // Pre-compile all shaders now so the first driving frame doesn't hitch
  renderer.compile(scene, camera);
  pct.textContent = 'READY';
  loaderEl.classList.add('hidden');
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const headWorld = new THREE.Vector3();
const lookWorld = new THREE.Vector3();
const fwd = new THREE.Vector3();
const fpQuat = new THREE.Quaternion();
const fpYawQuat = new THREE.Quaternion();
const fpPitchQuat = new THREE.Quaternion();
const fpRight = new THREE.Vector3();
const fpYAxis = new THREE.Vector3(0, 1, 0);
const fpsEl = document.getElementById('fps');
let fpsFrames = 0;
let fpsTime = 0;
function updateFps(rawDt) {
  fpsFrames++;
  fpsTime += rawDt;
  if (fpsTime >= 0.5 && fpsEl) {
    const fps = fpsFrames / fpsTime;
    fpsEl.textContent = `${fps < 10 ? fps.toFixed(1) : Math.round(fps)} FPS`;
    fpsFrames = 0;
    fpsTime = 0;
  }
}

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  updateFps(rawDt);
  if (carMixer) carMixer.update(rawDt);

  // --- Step vehicle physics & sync the car ---
  // raw (unclamped) dt so physics speed never depends on frame rate; the fixed
  // 1/60 s accumulator inside the vehicle handles huge deltas on its own
  const vstate = vehicle ? vehicle.update(rawDt) : null;
  updateTrackChunks();
  if (car) {
    carDelta.copy(car.position).sub(prevCarPos);
    if (!LITE) followSun(car.position); // sun shadow window follows the car
    if (cameraMode === 'third') {
      camera.position.add(carDelta);
      controls.target.copy(car.position).add(new THREE.Vector3(0, 0.9, 0));
      // Rotate the orbital offset around the car by the yaw it turned this frame,
      // so the chase camera swings to keep pace with the car's heading while
      // keeping the user's chosen orbit angle/zoom relative to the car.
      carForwardYaw.set(0, 0, 1).applyQuaternion(car.quaternion);
      const yaw = Math.atan2(carForwardYaw.x, carForwardYaw.z);
      if (prevCarYaw !== null) {
        let dyaw = yaw - prevCarYaw;
        dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); // wrap to [-π, π]
        camOffset.copy(camera.position).sub(controls.target);
        yawQuat.setFromAxisAngle(UP, dyaw);
        camOffset.applyQuaternion(yawQuat);
        camera.position.copy(controls.target).add(camOffset);
      }
      prevCarYaw = yaw;
    } else {
      prevCarYaw = null; // resync next time third person is active
    }
    prevCarPos.copy(car.position);
  }
  if (vstate) updateSpeedo(vstate);

  if (cameraMode === 'first' && car) {
    car.updateMatrixWorld(true);
    headWorld.copy(carHeadLocal).applyMatrix4(car.matrixWorld);
    camera.position.copy(headWorld);
    // Look direction: car forward (+Z) rotated by yaw/pitch (no per-frame allocs)
    fwd.set(0, 0, 1).applyQuaternion(car.getWorldQuaternion(fpQuat));
    fpYawQuat.setFromAxisAngle(fpYAxis, firstPersonYaw);
    fwd.applyQuaternion(fpYawQuat);
    fpRight.crossVectors(fwd, fpYAxis).normalize();
    fpPitchQuat.setFromAxisAngle(fpRight, firstPersonPitch);
    fwd.applyQuaternion(fpPitchQuat);
    lookWorld.copy(headWorld).add(fwd);
    camera.lookAt(lookWorld);
  } else {
    controls.update();
  }

  renderer.render(scene, camera);
}

init().catch((err) => {
  console.error(err);
  pct.textContent = 'FAILED TO LOAD MODELS';
});
animate();
