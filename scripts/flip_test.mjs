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
stubCar.position.set(45.2, -0.64, 3.2); // on the asphalt at the spawn slot
stubCar.updateMatrixWorld(true);
const placement = { x: 45.2, y: -0.86, z: 3.2, yaw: Math.PI - 0.04, groundPlaneY: -5.82 };
const vc = createVehicle({ car: stubCar, placement, track });
const b = vc.chassisBody;
for (let i = 0; i < 120; i++) vc.update(1 / 60);
console.log('settled: y =', b.position.y.toFixed(3));
// now flip the car upside down just above the road (like a real crash flip)
b.position.set(45.2, -0.35, 3.2);
b.quaternion.setFromEuler(Math.PI, 0, 0); // up-y = -1 → sphere mask must engage
b.velocity.set(0, 0, 0);
b.angularVelocity.set(0, 0, 0);
for (let i = 0; i < 240; i++) {
  vc.update(1 / 60);
  if (i % 30 === 0 || i === 239) {
    vc.chassisBody.vectorToWorldFrame(new (b.position.constructor)(0, 1, 0), new (b.position.constructor)(0, 1, 0));
    console.log('flip step', i, 'y =', b.position.y.toFixed(3));
  }
}
if (b.position.y < -4) { console.log('FAIL: fell through the world'); process.exit(1); }
console.log('PASS: flipped car settled on its roof at y =', b.position.y.toFixed(3));
process.exit(0);
