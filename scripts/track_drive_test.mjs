// Loads the real track glTF (manual mini-loader), builds THREE meshes,
// and reports for several probe points: ray from above vs cannon trimeshes.
import * as THREE from 'three';
import * as fs from 'fs';
import { createVehicle } from '../src/vehicle.js';

const g = JSON.parse(fs.readFileSync('Models/Race Track 1/scene.gltf', 'utf8'));
const bin = fs.readFileSync('Models/Race Track 1/scene.bin');
const nodes = g.nodes;
const parent = new Array(nodes.length).fill(-1);
nodes.forEach((n, i) => (n.children || []).forEach(c => parent[c] = i));

function accessorData(accIdx) {
  const acc = g.accessors[accIdx];
  const bv = g.bufferViews[acc.bufferView];
  const off = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const size = TYPE_SIZE[acc.type];
  const comps = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[acc.componentType];
  const stride = bv.byteStride || size * comps.BYTES_PER_ELEMENT;
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const base = off + i * stride;
    const arr = [];
    for (let c = 0; c < size; c++) arr.push(new comps(bin.buffer, bin.byteOffset + base + c * comps.BYTES_PER_ELEMENT, 1)[0]);
    out.push(arr);
  }
  return out;
}
function readIndices(accIdx) {
  const acc = g.accessors[accIdx];
  const bv = g.bufferViews[acc.bufferView];
  const off = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const comps = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[acc.componentType];
  const arr = new comps(bin.buffer, bin.byteOffset + off, acc.count);
  return Array.from(arr);
}

const track = new THREE.Group();
let meshCount = 0;
for (let i = 0; i < nodes.length; i++) {
  const n = nodes[i];
  if (n.mesh === undefined) continue;
  const mesh = g.meshes[n.mesh];
  for (const prim of mesh.primitives) {
    if (prim.mode !== undefined && prim.mode !== 4) continue; // triangles only
    const geo = new THREE.BufferGeometry();
    const pos = accessorData(prim.attributes.POSITION);
    const arr = new Float32Array(pos.length * 3);
    pos.forEach((p, j) => { arr[j*3] = p[0]; arr[j*3+1] = p[1]; arr[j*3+2] = p[2]; });
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    if (prim.indices !== undefined) geo.setIndex(readIndices(prim.indices));
    const matName = prim.material !== undefined ? (g.materials[prim.material].name || 'unknown') : 'unknown';
    const meshObj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: matName }));
    meshObj.name = n.name || mesh.name || 'unnamed';
    track.add(meshObj);
    meshCount++;
  }
}

// attach world transform (reuse node's TRS relative to parent chain)
function localMat(n) {
  if (n.matrix) return new THREE.Matrix4().fromArray(n.matrix.slice());
  const m = new THREE.Matrix4();
  m.compose(
    new THREE.Vector3().fromArray(n.translation || [0, 0, 0]),
    new THREE.Quaternion().fromArray(n.rotation || [0, 0, 0, 1]),
    new THREE.Vector3().fromArray(n.scale || [1, 1, 1])
  );
  return m;
}
const meshNodes = [];
nodes.forEach((n, i) => { if (n.mesh !== undefined) meshNodes.push(i); });
const worldMat = (i) => {
  const chain = [];
  let cur = i;
  while (cur !== -1) { chain.unshift(cur); cur = parent[cur]; }
  const m = new THREE.Matrix4();
  for (const idx of chain) m.multiply(localMat(nodes[idx]));
  return m;
};
// assign transforms: meshes were added in order of nodes.forEach with mesh — same order as track.children? track.add pushed each prim's mesh.
// Rebuild with transforms applied directly into geometry to keep it simple:
const track2 = new THREE.Group();
{
  let k = 0;
  for (const i of meshNodes) {
    const n = nodes[i];
    const mesh = g.meshes[n.mesh];
    const M = worldMat(i);
    for (const prim of mesh.primitives) {
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      const geo = track.children[k % track.children.length].geometry; // wrong pairing — skip
      k++;
    }
  }
}
// simpler: apply matrix to the meshes in the same creation order
{
  let idx = 0;
  for (const i of meshNodes) {
    const n = nodes[i];
    const mesh = g.meshes[n.mesh];
    const M = worldMat(i);
    for (const prim of mesh.primitives) {
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      const o = track.children[idx++];
      M.decompose(o.position, o.quaternion, o.scale);
    }
  }
}
track.updateMatrixWorld(true);
console.log('loaded', meshCount, 'mesh primitives');

const stubCar = new THREE.Object3D();
stubCar.position.set(45.2, -1.166, 3.2); // mirror the real spawn (bbox-min at road)
stubCar.updateMatrixWorld(true);
const placement = { x: 45.2, y: -0.86, z: 3.2, yaw: Math.PI - 0.04, groundPlaneY: -5.82 };
globalThis.__tracePrestep = true;
const vc = createVehicle({ car: stubCar, placement, track });
const b = vc.chassisBody;
// NOTE: createVehicle already pre-steps 240 iterations; inspect state after those
console.log('after pre-step y =', b.position.y.toFixed(3));
for (let i = 0; i < 120; i++) {
  vc.update(1 / 60);
  if (i % 20 === 0) {
    const w = vc.vehicle.wheelInfos[0];
    console.log('step', i, 'y=', b.position.y.toFixed(3), 'isInContact=', w.isInContact, 'surf=', w.raycastResult.body?.userData?.surface ?? null, 'suspLen=', w.suspensionLength?.toFixed?.(3));
  }
}

// === drive test: throttle for 11 game-seconds ===
vc.input.throttle = 1;
for (let s = 0; s < 22; s++) {
  for (let i = 0; i < 30; i++) vc.update(1 / 60);
  const w = vc.vehicle.wheelInfos[0];
  const spd = vc.chassisBody.velocity.length() * 3.6;
  console.log('drive t=', ((s + 1) * 0.5).toFixed(1), 's pos=', vc.chassisBody.position.x.toFixed(1), vc.chassisBody.position.y.toFixed(2), vc.chassisBody.position.z.toFixed(1),
    'speed=', spd.toFixed(0), 'km/h surf=', w.raycastResult.body?.userData?.surface ?? null, 'contact=', vc.vehicle.wheelInfos.map(w2 => w2.isInContact ? 1 : 0).join(''));
}
vc.input.throttle = 0;
// try reversing out of the wedged state
vc.input.brake = 1;
for (let s = 0; s < 20; s++) {
  for (let i = 0; i < 30; i++) vc.update(1 / 60);
  const w = vc.vehicle.wheelInfos[0];
  const spd = vc.chassisBody.velocity.length() * 3.6;
  console.log('reverse t=', ((s + 1) * 0.5).toFixed(1), 'z=', vc.chassisBody.position.z.toFixed(1), 'speed=', spd.toFixed(0), 'contact=', vc.vehicle.wheelInfos.map(w2 => w2.isInContact ? 1 : 0).join(''));
}
vc.input.brake = 0;


// === teleport onto concrete circuit: sample several points, check contact + grip ===
for (const [px, pz] of [[-28, 33], [-24, -55], [-20, -43], [-20, -11]]) {
  // compute concrete y at point via THREE raycast is unavailable here; use last known hits from THREE probe
  const yGuess = px === -28 ? -0.15 : px === -24 ? -0.04 : px === -20 && pz === -43 ? 0.11 : 0.2;
  vc.chassisBody.position.set(px, yGuess + 0.8, pz);
  vc.chassisBody.velocity.set(0, 0, 0);
  vc.chassisBody.angularVelocity.set(0, 0, 0);
  vc.chassisBody.quaternion.setFromEuler(0, Math.PI - 0.04, 0);
  vc.chassisBody.updateAABB();
  for (let i = 0; i < 150; i++) vc.update(1 / 60);
  console.log('concrete drop @(', px, pz, ') y=', vc.chassisBody.position.y.toFixed(2),
    'surf=', vc.vehicle.wheelInfos.map(w => w.raycastResult.body?.userData?.surface ?? null).join(','),
    'slip=', vc.vehicle.wheelInfos.map(w => w.frictionSlip.toFixed(2)).join(','),
    'contact=', vc.vehicle.wheelInfos.map(w => w.isInContact ? 1 : 0).join(''));
}
const w = vc.vehicle.wheelInfos[0];
console.log('wheel0 raycast after 120 steps: hasHit=', w.raycastResult.hasHit, 'dist=', w.raycastResult.distance?.toFixed?.(3), 'dir=', w.raycastResult.directionWorld?.toString());
const surf = vc.vehicle.wheelInfos.map(w => w.raycastResult.body?.userData?.surface);
console.log('wheel surfaces:', surf.join(','));
const slip = vc.vehicle.wheelInfos.map(w => w.frictionSlip);
console.log('frictionSlip:', slip.map(n => n.toFixed(2)).join(','));

// ---- debug: manual rays ----
const res = vc.vehicle.wheelInfos[0].raycastResult;
const rayHit = (px, pz, y0 = 5, y1 = -8) => {
  res.reset();
  const from = new (vc.chassisBody.position.constructor)(px, y0, pz);
  const to = new (vc.chassisBody.position.constructor)(px, y1, pz);
  vc.world.rayTest(from, to, res);
  const r = { hasHit: res.hasHit, surf: res.body?.userData?.surface ?? null, py: res.hasHit ? +res.hitPointWorld.y.toFixed(2) : null };
  return r;
};
console.log('ray at spawn      :', JSON.stringify(rayHit(45.2, 3.2)));
console.log('ray at concrete   :', JSON.stringify(rayHit(-28, 33)));
console.log('ray at grass(51,-143):', JSON.stringify(rayHit(51, -143)));

// ray without skipBackfaces (manual intersectWorld options) — use raycastAny via world.raycastAny? rayTest hardcodes skipBackfaces; use Ray via world.ray? Use 'raycastClosest' with options:
const res2 = new (res.constructor)();
const rayHit2 = (px, pz, y0 = 5, y1 = -8) => {
  res2.reset();
  const from = new (vc.chassisBody.position.constructor)(px, y0, pz);
  const to = new (vc.chassisBody.position.constructor)(px, y1, pz);
  vc.world.raycastClosest(from, to, { skipBackfaces: false }, res2);
  const r = { hasHit: res2.hasHit, bodyId: res2.body?.id ?? null, surf: res2.body?.userData?.surface ?? null, py: res2.hasHit ? +res2.hitPointWorld.y.toFixed(2) : null, nY: res2.hasHit ? +res2.hitNormalWorld.y.toFixed(2) : null };
  return r;
};
console.log('rayNoSkip spawn   :', JSON.stringify(rayHit2(45.2, 3.2)));
console.log('rayNoSkip concrete:', JSON.stringify(rayHit2(-28, 33)));
const bySurf = {};
for (const b of vc.world.bodies) { const s = b.userData?.surface ?? 'plain'; (bySurf[s] ??= []).push(b.id); }
console.log('bodies by surface:', JSON.stringify(bySurf));
console.log('total flipped triangles:', globalThis.__flips ?? 0, JSON.stringify(globalThis.__flipSurface ?? {}));
// ---- compare flip predicate vs cannon's Trimesh.getNormal on body 0 ----
{
  const shape = vc.world.bodies[0].shapes[0];
  void 0;
  const V = shape.vertices, I = shape.indices;
  const getV = (i) => [V[i*3], V[i*3+1], V[i*3+2]];
  let bothUp = 0, bothDown = 0, mineUpCannonDown = 0, mineDownCannonUp = 0;
  const cb = [0,0,0], ab = [0,0,0], nC = [0,0,0];
  for (let t = 0; t < shape.indices.length; t += 3) {
    const ia = I[t], ib = I[t+1], ic = I[t+2];
    // cannon: computeNormal(vb, va, vc) -> (vc' - vb') x (vb' - va') with (vb, va, vc) args
    const a = getV(ia), b = getV(ib), c = getV(ic);
    const ab2 = [a[0]-b[0], a[1]-b[1], a[2]-b[2]];      // va - vb
    const cb2 = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];      // vc - va
    const nx = cb2[1]*ab2[2] - cb2[2]*ab2[1], ny = cb2[2]*ab2[0] - cb2[0]*ab2[2], nz = cb2[0]*ab2[1] - cb2[1]*ab2[0];
    // mine: ab = vb - va, cb = vc - vb, n = cb x ab
    const ab3 = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], cb3 = [c[0]-b[0], c[1]-b[1], c[2]-b[2]];
    const ny3 = cb3[2]*ab3[0] - cb3[0]*ab3[2];
    const cannonUp = ny > 0, mineUp = ny3 > 0;
    if (cannonUp && mineUp) bothUp++; else if (!cannonUp && !mineUp) bothDown++; else if (cannonUp && !mineUp) mineUpCannonDown++; else mineDownCannonUp++;
  }
  console.log('bothUp', bothUp, 'bothDown', bothDown, 'mineUp/cannonDown', mineUpCannonDown, 'mineDown/cannonUp', mineDownCannonUp);
}

// ---- height sweep: teleport chassis to various heights, check wheel contact ----
{
  for (const y of [0.4, 0.0, -0.3, -0.5, -0.7, -0.9, -1.2, -2.0]) {
    b.position.set(45.2, y, 2.835);
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, 0, 0);
    b.quaternion.setFromEuler(0, Math.PI - 0.04, 0);
    b.updateAABB();
    for (let i = 0; i < 30; i++) vc.update(1 / 60);
    const w = vc.vehicle.wheelInfos[0];
    console.log('teleport y=', y.toFixed(2), '-> settled y=', b.position.y.toFixed(3),
      'contact=', w.isInContact, 'surf=', w.raycastResult.body?.userData?.surface ?? null, 'suspLen=', w.suspensionLength?.toFixed?.(3));
  }
}
process.exit(0);
