// Vehicle physics: cannon-es RaycastVehicle (car-specific raycast-wheel model)
// + a custom internal-combustion engine model (torque curve, gearbox, final drive).
import * as CANNON from 'cannon-es';
import * as THREE from 'three';

// ---------- cannon-es octree fast path ----------
// Upstream cannon-es Octree.aabbQuery pushes the children of every visited node
// onto the search queue WITHOUT checking whether they overlap the query AABB, so
// every trimesh query (wheel rays + chassis sphere narrowphase) walks the ENTIRE
// octree. With ~200 collision cells that is millions of wasted node visits per
// physics step. Replace Trimesh#getTrianglesInAABB with a properly culled
// traversal: a child is only visited when it actually overlaps the query AABB.
// Same signature / semantics (input AABB in trimesh-local units), same results.
{
  const q = new CANNON.AABB();
  const stack = [];
  CANNON.Trimesh.prototype.getTrianglesInAABB = function (aabb, result) {
    const scale = this.scale;
    const l = q.lowerBound;
    const u = q.upperBound;
    l.set(aabb.lowerBound.x / scale.x, aabb.lowerBound.y / scale.y, aabb.lowerBound.z / scale.z);
    u.set(aabb.upperBound.x / scale.x, aabb.upperBound.y / scale.y, aabb.upperBound.z / scale.z);
    stack.length = 0;
    stack.push(this.tree);
    while (stack.length) {
      const node = stack.pop();
      if (!node.aabb.overlaps(q)) continue;
      const data = node.data;
      for (let i = 0; i < data.length; i++) result.push(data[i]);
      const children = node.children;
      for (let i = 0; i < children.length; i++) {
        const c = children[i];
        if (c.aabb.overlaps(q)) stack.push(c);
      }
    }
    return result;
  };
}

// ---------- World / physics scale ----------
// The car model is shrunk 2x (2.1m long). Visual + physics stay consistent
// because the model scale and all physics constants derive from the same factor.
const SIZE = 0.5;
const WHEEL = { radius: 0.37 * SIZE, width: 0.27 * SIZE, rawRadius: 0.51, rawWidth: 0.375 };

// ---------- Custom engine model ----------
class RallyEngine {
  constructor() {
    this.idle = 950;
    this.redline = 7200;
    this.shiftUp = 6750;
    this.shiftDown = 3100;
    this.gearRatios = [3.42, 2.18, 1.55, 1.16, 0.88]; // 5-speed
    this.reverseRatio = 3.62;
    this.finalDrive = 4.1;
    this.drivetrainEfficiency = 0.93;
    this.gear = 1;            // 1..5
    this.mode = 'forward';    // 'forward' | 'reverse'
    this.rpm = this.idle;
    // Torque curve control points (rpm -> Nm)
    this.curve = [
      [950, 150], [2000, 320], [3000, 372], [4000, 385],
      [5000, 355], [6000, 290], [6800, 205], [7200, 90],
    ];
  }

  torqueAt(rpm) {
    const c = this.curve;
    if (rpm <= c[0][0]) return c[0][1];
    for (let i = 1; i < c.length; i++) {
      if (rpm <= c[i][0]) {
        const [x0, y0] = c[i - 1];
        const [x1, y1] = c[i];
        const t = (rpm - x0) / (x1 - x0);
        return y0 + (y1 - y0) * t;
      }
    }
    return c[c.length - 1][1];
  }

  activeRatio() {
    return this.mode === 'reverse' ? this.reverseRatio : this.gearRatios[this.gear - 1];
  }

  /**
   * Returns { force (total, N), rpm } to be applied to the driven wheels.
   * @param throttle 0..1
   * @param forwardSpeed signed speed along car forward axis (m/s)
   * @param direction +1 = drive forward, -1 = reverse (0 = coast)
   */
  update(throttle, forwardSpeed, direction) {
    this.mode = direction === -1 ? 'reverse' : 'forward';
    const wheelCirc = 2 * Math.PI * WHEEL.radius;
    const wheelRpm = Math.abs(forwardSpeed) / wheelCirc * 60;

    // Gear selection based on wheel-derived engine speed
    let ratio = this.activeRatio();
    let rpm = wheelRpm * ratio * this.finalDrive;
    if (this.mode === 'forward') {
      rpm = Math.max(rpm, this.idle);
      // Automatic up/down shifting
      if (rpm >= this.shiftUp && this.gear < this.gearRatios.length) this.gear++;
      else if (rpm <= this.shiftDown && this.gear > 1) this.gear--;
    } else {
      rpm = Math.max(rpm, this.idle);
    }

    // Rev the engine up from a standstill so launches feel alive
    if (throttle > 0 && Math.abs(forwardSpeed) < 4) {
      rpm = Math.max(rpm, 2500 + throttle * 1800);
    }
    rpm = Math.min(rpm, this.redline);
    this.rpm = rpm;

    const torque = this.torqueAt(rpm) * throttle;
    const force = torque * ratio * this.finalDrive / WHEEL.radius * this.drivetrainEfficiency;
    return { force, rpm };
  }

  gearLabel() {
    return this.mode === 'reverse' ? 'R' : String(this.gear);
  }
}

// ---------- Wheel mesh builder (hides the skinned model wheels) ----------
function createWheelMesh() {
  const g = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92, metalness: 0.0 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.35, metalness: 0.85 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5, metalness: 0.6 });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL.rawRadius, WHEEL.rawRadius, 0.34, 28), tireMat);
  tire.rotation.z = Math.PI / 2;
  g.add(tire);

  // white rally rim with a dark hub
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.35, 20), rimMat);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.37, 12), hubMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  // simple rim "spokes" so wheel rotation is visible
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    for (const s of [1, -1]) {
      const lug = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.09), hubMat);
      lug.position.set(s * 0.185, Math.cos(a) * 0.19, Math.sin(a) * 0.19);
      lug.rotation.x = a;
      g.add(lug);
    }
  }

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// ---------- Track collision builder ----------
const SURFACE_GRIP = { asphalt: 2.1, concrete: 2.0, kerb: 1.6, grass: 0.85, structure: 1.0 };

// cannon-es stores trimesh indices in an Int16Array — anything with more than
// 32767 vertices wraps and produces phantom triangles in random places, so
// every trimesh must be chunked below that limit.
const MAX_CHUNK_VERTS = 30000;

// Visual-only meshes that must not participate in physics
// (alpha-tested grass tufts / tree billboards scattered over the whole map).
const VISUAL_ONLY = /^(green|trees_sheet)$/;

function classifySurface(o) {
  const mat = (o.material?.name || '').toLowerCase();
  const name = (o.name || '').toLowerCase();
  const tag = mat + ' ' + name;
  if (VISUAL_ONLY.test(mat)) return null; // skip — decoration, not collision
  if (/grass_terrain|trkgras/.test(tag)) return 'grass';
  if (/kerb/.test(tag)) return 'kerb';
  if (/conc/.test(tag)) return 'concrete'; // TRKCONC — the kart circuit slab itself
  if (/asphalt|racetrack|marking|parking/.test(tag)) return 'asphalt';
  return 'structure'; // tyres, barriers, walls, fences, buildings, trucks, tanks…
}

// ---------- Collision filter groups ----------
// The chassis body collides with the world only through 9 spheres + 1 box.
// The spheres are the *only* shapes that reach the trimesh narrowphase (the box
// has no trimesh solver), and in normal upright driving they never touch the
// flat driving slabs — yet the dense road cells made sphereTrimesh grind every
// triangle within their AABBs every step. So: flat class trimeshes get their
// own group; while the car is upright the chassis mask excludes it (an upside-
// down car restores it so it can land on its roof). The wheel rays use mask -1
// and are unaffected. Curbs/walls stay enabled always — you drive on/into those.
const CG_FALLBACK = 1;   // the giant safety-net slab (default group)
const CG_CHASSIS = 2;
const CG_ROAD = 4;       // asphalt + concrete (tesseltated kart slab — the hot ones)
const CG_KERB = 8;       // kerbs — kept on, they're real trip hazards
const CG_STRUCTURE = 16; // barriers, walls, tyres, trucks, buildings
const CG_GRASS = 32;     // grass — flat, and never reached by an upright chassis
export const SURFACE_GROUP = {
  asphalt: CG_ROAD, concrete: CG_ROAD, kerb: CG_KERB, grass: CG_GRASS, structure: CG_STRUCTURE,
};

function flushChunk(world, surface, chunk) {
  if (!chunk.vertices.length || !chunk.indices.length) return 0;
  const shape = new CANNON.Trimesh(chunk.vertices, chunk.indices);
  const body = new CANNON.Body({ type: CANNON.Body.STATIC, shape });
  body.collisionFilterGroup = SURFACE_GROUP[surface] ?? CG_STRUCTURE;
  body.position.set(0, 0, 0);
  body.updateAABB();
  body.userData = { surface };
  world.addBody(body);
  return chunk.indices.length / 3;
}

// Emits the triangles of a mesh (already world-transformed into `vertices`/`indices`)
// into chunks of at most MAX_CHUNK_VERTS vertices, flushing full chunks to the world.
function emitChunks(world, surface, vertices, indices, stats) {
  let chunk = { vertices: [], indices: [] };
  const map = new Map();
  let count = 0;
  const flush = () => {
    if (!chunk.indices.length) return;
    stats.tris += flushChunk(world, surface, chunk);
    chunk = { vertices: [], indices: [] };
    map.clear();
    count = 0;
  };
  for (let t = 0; t < indices.length; t += 3) {
    for (const srcIdx of [indices[t], indices[t + 1], indices[t + 2]]) {
      let dst = map.get(srcIdx);
      if (dst === undefined) {
        dst = count++;
        map.set(srcIdx, dst);
        chunk.vertices.push(vertices[srcIdx * 3], vertices[srcIdx * 3 + 1], vertices[srcIdx * 3 + 2]);
      }
      chunk.indices.push(dst);
    }
    if (count >= MAX_CHUNK_VERTS) flush();
  }
  flush();
}

function meshCenter(o) {
  const g = o.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  return c.applyMatrix4(o.matrixWorld);
}

// Bins meshes into CELL x CELL metre grid cells (relative to each surface class)
// so each emitted chunk body has a tight AABB — broadphase/octree can then cull
// almost all triangles for any given wheel ray.
const CELL = 40;

function createSurfaceBodies(world, track) {
  const buckets = { asphalt: [], concrete: [], kerb: [], grass: [], structure: [] };
  track.traverse((o) => {
    if (!o.isMesh) return;
    const cls = classifySurface(o);
    if (cls) buckets[cls].push(o);
  });

  const v = new THREE.Vector3();
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const [surface, meshes] of Object.entries(buckets)) {
    const stats = { tris: 0 };
    // group meshes by grid cell
    const cells = new Map();
    for (const o of meshes) {
      o.updateWorldMatrix(true, false);
      const c = meshCenter(o);
      const key = Math.floor(c.x / CELL) + ',' + Math.floor(c.z / CELL);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(o);
    }
    for (const cellMeshes of cells.values()) {
      // concatenate world-space triangle data for the whole cell
      const verts = [];
      const indices = [];
      for (const o of cellMeshes) {
        const g = o.geometry;
        const pos = g.attributes.position;
        if (!pos) continue;
        const base = verts.length / 3;
        for (let i = 0; i < pos.count; i++) {
          v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld);
          verts.push(v.x, v.y, v.z);
        }
        if (g.index) {
          for (let i = 0; i < g.index.count; i++) indices.push(g.index.getX(i) + base);
        } else {
          for (let i = 0; i < pos.count; i++) indices.push(base + i);
        }
      }
      // Normalize triangle orientation: cannon-es rays (and the RaycastVehicle)
      // skip back faces, so any triangle whose geometric normal points downward
      // is invisible to the wheels — flip it so the surface supports the car.
      // (Normal matches cannon-es Trimesh.computeNormal exactly: n = (c-a) x (a-b).)
      for (let t = 0; t < indices.length; t += 3) {
        const ia = indices[t] * 3, ib = indices[t + 1] * 3, ic = indices[t + 2] * 3;
        va.set(verts[ia], verts[ia + 1], verts[ia + 2]);
        vb.set(verts[ib], verts[ib + 1], verts[ib + 2]);
        vc.set(verts[ic], verts[ic + 1], verts[ic + 2]);
        ab.subVectors(va, vb);
        cb.subVectors(vc, va);
        n.crossVectors(cb, ab);
        if (n.y < 0) {
          const tmp = indices[t + 1];
          indices[t + 1] = indices[t + 2];
          indices[t + 2] = tmp;
        }
      }
      stats.tris += emitChunks(world, surface, verts, indices, stats);
    }
    if (stats.tris > 0) console.log(`surface '${surface}': ${meshes.length} meshes, ${stats.tris} tris`);
  }
}

// ---------- Vehicle controller ----------
export function createVehicle({ car, placement, track }) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  // Default broadphase uses bounding SPHERES — a cell within ~100 m of the car
  // becomes a narrowphase candidate, so hundreds of trimesh checks ran per step
  // (nearly all returning zero triangles). AABBs are far tighter.
  world.broadphase.useBoundingBoxes = true;
  world.broadphase.autoDetectAxis(); // sort the axis-list along the axis with most spread
  world.allowSleep = false;
  world.solver.iterations = 12;

  const groundY = placement.y;
  const spawnYaw = placement.yaw ?? 0;

  // --- Track surfaces as trimesh colliders with per-surface grip ---
  if (track) createSurfaceBodies(world, track);

  // Fallback safety net at the visual ground-disc level — a huge finite slab.
  // (An infinite PLANE is not usable here: cannon-es tests every plane-vs-trimesh
  // vertex pair every step, which grinds the engine to a halt with big trimeshes.)
  const fallbackY = placement.groundPlaneY ?? groundY;
  const groundBody = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Box(new CANNON.Vec3(2000, 0.5, 2000)) });
  groundBody.position.set(0, fallbackY - 0.5, 0);
  groundBody.updateAABB();
  groundBody.userData = { surface: 'grass' };
  world.addBody(groundBody);

  // --- Chassis body: origin (COM) at the box center, kept as LOW as possible ---
  // Low COM kills the flipping tendency at speed (weight transfer acts on a shorter lever)
  const CHASSIS_OFFSET_LOCAL = new THREE.Vector3(0, 0.5, 0.365);
  const yawQuat = new CANNON.Quaternion();
  yawQuat.setFromEuler(0, spawnYaw, 0);
  const rotatedOffset = new CANNON.Vec3(CHASSIS_OFFSET_LOCAL.x, CHASSIS_OFFSET_LOCAL.y, CHASSIS_OFFSET_LOCAL.z);
  yawQuat.vmult(rotatedOffset, rotatedOffset);
  const chassisBody = new CANNON.Body({
    mass: 950,
    angularDamping: 0.55,
    linearDamping: 0.015,
  });
  chassisBody.collisionFilterGroup = CG_CHASSIS;
  // Upright driving: fallback slab + kerbs + walls/barriers only. The flat
  // asphalt/concrete/grass trimeshes are excluded — flipped cars re-include
  // them in the per-step up-vector check (see update()).
  chassisBody.collisionFilterMask = CG_FALLBACK | CG_KERB | CG_STRUCTURE;
  chassisBody.addShape(new CANNON.Box(new CANNON.Vec3(0.44, 0.14, 0.875)), new CANNON.Vec3(0, 0, 0));
  // Collision spheres — cannon-es has no Box-vs-Trimesh solver, so when the car
  // flips the wheel rays point up, hit nothing, and the chassis would sink
  // through the track. Spheres along every axis catch the road instead. They
  // are placed high/tight so they don't touch the road while driving upright.
  const CHASSIS_SPHERES = [
    { p: [0, 0.10, 0], r: 0.22 },                                  // roof — upside down
    { p: [0.30, 0, 0], r: 0.19 }, { p: [-0.30, 0, 0], r: 0.19 },   // sides — rolled over
    { p: [0, 0.07, 0.58], r: 0.25 }, { p: [0, 0.07, -0.58], r: 0.25 }, // nose / tail
    { p: [0.28, 0.12, 0.40], r: 0.17 }, { p: [-0.28, 0.12, 0.40], r: 0.17 },
    { p: [0.28, 0.12, -0.40], r: 0.17 }, { p: [-0.28, 0.12, -0.40], r: 0.17 }, // roof corners — diagonals
  ];
  for (const s of CHASSIS_SPHERES) {
    chassisBody.addShape(new CANNON.Sphere(s.r), new CANNON.Vec3(s.p[0], s.p[1], s.p[2]));
  }
  chassisBody.position.set(
    placement.x + rotatedOffset.x,
    car.position.y + rotatedOffset.y,
    placement.z + rotatedOffset.z,
  );
  // Face the car along its spawn yaw (start line → into the kart circuit)
  chassisBody.quaternion.setFromEuler(0, spawnYaw, 0);
  chassisBody.updateAABB();
  world.addBody(chassisBody);

  // --- RaycastVehicle with 4 wheels (AWD rally layout) ---
  const vehicle = new CANNON.RaycastVehicle({
    chassisBody,
    indexForwardAxis: 2,
    indexRightAxis: 0,
    indexUpAxis: 1,
  });

  // Raw model wheel anchors, scaled to the world size (car scale = 0.36)
  const WHEEL_ANCHOR = { x: 1.03 * 0.36, y: 1.43 * 0.36, frontZ: 3.10 * 0.36, rearZ: -1.07 * 0.36 };
  const wheelOffsets = [
    { x: WHEEL_ANCHOR.x, y: WHEEL_ANCHOR.y, z: WHEEL_ANCHOR.frontZ, front: true },
    { x: -WHEEL_ANCHOR.x, y: WHEEL_ANCHOR.y, z: WHEEL_ANCHOR.frontZ, front: true },
    { x: WHEEL_ANCHOR.x, y: WHEEL_ANCHOR.y, z: WHEEL_ANCHOR.rearZ, front: false },
    { x: -WHEEL_ANCHOR.x, y: WHEEL_ANCHOR.y, z: WHEEL_ANCHOR.rearZ, front: false },
  ];
  const frontStiffness = 115;
  const rearStiffness = 115; // perfectly symmetric — pitch emerges from weight transfer, not a stiffness bias
  for (const o of wheelOffsets) {
    vehicle.addWheel({
      radius: WHEEL.radius,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: o.front ? frontStiffness : rearStiffness,
      suspensionRestLength: 0.08,
      maxSuspensionForce: 90000,
      maxSuspensionTravel: 0.055,
      dampingCompression: 3.6,
      dampingRelaxation: 2.6,
      frictionSlip: 1.8,
      rollInfluence: 0.18,
      axleLocal: new CANNON.Vec3(1, 0, 0),
      isFrontWheel: o.front,
      // Attachment height = wheel center, relative to the low COM
      chassisConnectionPointLocal: new CANNON.Vec3(
        o.x - CHASSIS_OFFSET_LOCAL.x,
        o.y - CHASSIS_OFFSET_LOCAL.y,
        o.z - CHASSIS_OFFSET_LOCAL.z,
      ),
    });
  }
  vehicle.addToWorld(world);

  // Pre-step so the car settles onto its suspension at init (equilibrium,
  // not dropped from spawn height) before the first frame renders
  for (let i = 0; i < 240; i++) world.step(1 / 60, 1 / 60, 1);

  // --- Hide the skinned wheel meshes, substitute dynamic wheel meshes ---
  const skinnedWheelNames = [
    'Mitsubishi.Wheel.Ft.L_0', 'Mitsubishi.Wheel.Ft.R_0',
    'Mitsubishi.Wheel.Bk.L_0', 'Mitsubishi.Wheel.Bk.R_0',
  ];
  car.traverse((o) => {
    if (skinnedWheelNames.includes(o.name)) o.visible = false;
  });

  const wheelAnchors = [
    { x: 1.03, y: 1.43, z: 3.10 },   // FL (model raw units)
    { x: -1.03, y: 1.43, z: 3.10 },  // FR
    { x: 1.03, y: 1.43, z: -1.07 },  // RL
    { x: -1.03, y: 1.43, z: -1.07 }, // RR
  ];
  const steerGroups = [];
  const spinGroups = [];
  const baseY = wheelAnchors.map((a) => a.y);
  wheelAnchors.forEach((a, i) => {
    const steer = new THREE.Group();
    steer.position.set(a.x, a.y, a.z);
    const spin = createWheelMesh();
    steer.add(spin);
    car.add(steer);
    steerGroups.push(steer);
    spinGroups.push(spin);
  });

  // --- Last-known-good snapshot (upright + wheels grounded) for R / auto-respawn ---
  const snapPos = new CANNON.Vec3();
  const snapQuat = new CANNON.Quaternion();
  let snapValid = false;
  let snapTimer = 0;
  const upTmp = new CANNON.Vec3();
  let chassisUpright = true; // drives collisionFilterMask (see per-step flip below)
  const captureSnap = () => {
    snapPos.copy(chassisBody.position);
    snapQuat.copy(chassisBody.quaternion);
    snapValid = true;
  };
  const respawnAt = (pos, quat) => {
    chassisBody.position.copy(pos);
    chassisBody.quaternion.copy(quat);
    chassisBody.velocity.set(0, 0, 0);
    chassisBody.angularVelocity.set(0, 0, 0);
    chassisBody.updateAABB();
  };
  const respawn = () => {
    if (snapValid) {
      respawnAt(snapPos, snapQuat);
    } else {
      chassisBody.position.set(placement.x, placement.y + 0.6, placement.z);
      chassisBody.quaternion.setFromEuler(0, spawnYaw, 0);
      chassisBody.velocity.set(0, 0, 0);
      chassisBody.angularVelocity.set(0, 0, 0);
      chassisBody.updateAABB();
    }
  };

  // Seed the last-good snapshot with the settled spawn pose (upright, grounded)
  captureSnap();

  // --- Input state ---
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  const carOffset = new THREE.Vector3();
  const carQuatTmp = new THREE.Quaternion();
  let steerAngle = 0;
  const engine = new RallyEngine();

  // Speed along the car's forward axis (signed)
  const forwardVec = new CANNON.Vec3();
  const getForwardSpeed = () => {
    forwardVec.set(0, 0, 1);
    chassisBody.vectorToWorldFrame(forwardVec, forwardVec);
    return chassisBody.velocity.dot(forwardVec);
  };

  const keyMap = {
    ArrowUp: 'throttle', ArrowDown: 'brake',
    ArrowLeft: 'steerLeft', ArrowRight: 'steerRight',
    Space: 'handbrake',
  };
  const pressed = new Set();
  const onKey = (e, down) => {
    if (down && e.code === 'KeyR') { // reset car to the last good spot
      e.preventDefault();
      respawn();
      return;
    }
    const action = keyMap[e.code];
    if (!action) return;
    e.preventDefault();
    if (down) pressed.add(e.code); else pressed.delete(e.code);
    input.throttle = pressed.has('ArrowUp') ? 1 : 0;
    input.brake = pressed.has('ArrowDown') ? 1 : 0;
    const left = pressed.has('ArrowLeft') ? 1 : 0;
    const right = pressed.has('ArrowRight') ? 1 : 0;
    input.steer = left - right; // + = left
    input.handbrake = pressed.has('Space');
  };
  const keydown = (e) => onKey(e, true);
  const keyup = (e) => onKey(e, false);
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
  }

  // --- Per-frame update ---
  const state = { speedKmh: 0, rpm: engine.idle, gearLabel: '1', handbrake: false, skid: false };

  // Fixed-timestep physics (frame-rate independent). A wall-clock accumulator
  // feeds a 1/60 s step; the budget of substeps per frame is capped so a huge
  // frame hitch can never spiral the CPU.
  const FIXED = 1 / 60;
  const MAX_STEPS = 30; // ≈0.5 s of physics backlog per frame — enough for hiccups,
                       // small enough to never death-spiral at low frame rates
  let accumulator = 0;

  // Interpolation temps (fixed steps are rendered between prev/curr states)
  const stepPrevPos = new THREE.Vector3();
  const stepPrevQuat = new THREE.Quaternion();
  const stepCurrPos = new THREE.Vector3();
  const stepCurrQuat = new THREE.Quaternion();
  const interpQuat = new THREE.Quaternion();
  stepPrevPos.set(chassisBody.position.x, chassisBody.position.y, chassisBody.position.z);
  stepPrevQuat.set(chassisBody.quaternion.x, chassisBody.quaternion.y, chassisBody.quaternion.z, chassisBody.quaternion.w);
  stepCurrPos.copy(stepPrevPos);
  stepCurrQuat.copy(stepPrevQuat);

  const update = (dt) => {
    accumulator += dt;
    if (accumulator > MAX_STEPS * FIXED) accumulator = MAX_STEPS * FIXED;
    let stepped = false;
    let forwardSpeed = getForwardSpeed();
    let speedKmh = Math.abs(forwardSpeed) * 3.6;
    let rpm = engine.idle;
    let gearLabel = engine.gearLabel();

    while (accumulator >= FIXED) {
      stepped = true;
      // remember the state at the start of the last sub-step (for interpolation)
      stepPrevPos.set(chassisBody.position.x, chassisBody.position.y, chassisBody.position.z);
      stepPrevQuat.set(chassisBody.quaternion.x, chassisBody.quaternion.y, chassisBody.quaternion.z, chassisBody.quaternion.w);

      forwardSpeed = getForwardSpeed();
      speedKmh = Math.abs(forwardSpeed) * 3.6;

      // --- Drive modes: Up = gas forward (always), Down = brake when moving
      // forward, reverse gas otherwise ---
      let direction = 0;   // +1 forward, -1 reverse
      let throttle = 0;
      let braking = false;
      if (input.throttle) {
        direction = 1;
        throttle = input.throttle;
      } else if (input.brake) {
        if (forwardSpeed > 0.5) {
          braking = true; // moving forward → service brake
        } else {
          direction = -1; // at standstill / rolling back → reverse gas
          throttle = input.brake;
        }
      }

      // --- Engine → wheel forces (AWD split) ---
      // cannon-es rolls the chassis toward body-local -Z for positive engine force;
      // forward uses the negated sign (car drives world -Z = model nose), reverse the raw one.
      const engineOut = engine.update(throttle, forwardSpeed, direction);
      rpm = engineOut.rpm;
      gearLabel = engine.gearLabel();
      const forcePerWheel = engineOut.force / 4;
      const sign = engine.mode === 'reverse' ? 1 : -1;
      for (let i = 0; i < 4; i++) {
        vehicle.applyEngineForce(sign * forcePerWheel, i);
      }

      // --- Surface-dependent grip (asphalt / concrete / kerb / grass / structure) ---
      for (let i = 0; i < 4; i++) {
        const surf = vehicle.wheelInfos[i].raycastResult
          ? vehicle.wheelInfos[i].raycastResult.body?.userData?.surface
          : null;
        let slip = SURFACE_GRIP[surf] ?? SURFACE_GRIP.grass;
        if (input.handbrake && i >= 2) slip *= 0.4; // rear lock-up
        vehicle.wheelInfos[i].frictionSlip = slip;
      }

      // --- Brakes (front-biased) + handbrake (rear lock + rear grip loss) ---
      const serviceBrake = 55;
      for (let i = 0; i < 4; i++) vehicle.setBrake(braking ? serviceBrake : 8, i);
      if (input.handbrake) {
        vehicle.setBrake(220, 2); // rear left
        vehicle.setBrake(220, 3); // rear right
      }

      // --- Steering: speed-sensitive, smoothed ---
      const maxSteer = 0.55 / (1 + speedKmh * 0.045);
      const targetSteer = input.steer * maxSteer;
      steerAngle += (targetSteer - steerAngle) * Math.min(1, FIXED * 7);
      vehicle.setSteeringValue(steerAngle, 0);
      vehicle.setSteeringValue(steerAngle, 1);

      world.step(FIXED, FIXED, 1);

      // --- Flip the flat-road collision mask based on chassis up-vector ---
      // Upright → skip the tessellated asphalt/concrete/grass cells (no chassis
      // sphere ever touches them, so the narrowphase work is pure overhead).
      // Flipped/nose-down → full mask so the spheres land the car on its roof.
      upTmp.set(0, 1, 0);
      chassisBody.vectorToWorldFrame(upTmp, upTmp);
      const wantUpright = upTmp.y > 0.55;
      if (wantUpright !== chassisUpright) {
        chassisUpright = wantUpright;
        chassisBody.collisionFilterMask = wantUpright
          ? CG_FALLBACK | CG_KERB | CG_STRUCTURE
          : CG_FALLBACK | CG_ROAD | CG_KERB | CG_STRUCTURE | CG_GRASS;
      }
      accumulator -= FIXED;
    }

    // --- Remember a good spot (upright + all wheels grounded), and never let the
    // car end up underground — if it tunneled through, snap back to the last spot.
    snapTimer += dt;
    if (snapTimer >= 0.5) {
      snapTimer = 0;
      upTmp.set(0, 1, 0);
      chassisBody.vectorToWorldFrame(upTmp, upTmp);
      if (upTmp.y > 0.6 && vehicle.wheelInfos.every((w) => w.isInContact)) captureSnap();
    }
    if (chassisBody.position.y < (placement.groundPlaneY ?? placement.y) + 0.5) {
      const b = placement.bounds;
      const x = chassisBody.position.x, z = chassisBody.position.z;
      if (!b || (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ)) respawn();
    }

    if (stepped) {
      stepCurrPos.set(chassisBody.position.x, chassisBody.position.y, chassisBody.position.z);
      stepCurrQuat.set(chassisBody.quaternion.x, chassisBody.quaternion.y, chassisBody.quaternion.z, chassisBody.quaternion.w);
    } else {
      // no physics step this frame (high-refresh monitor) — hold the last pose
      stepPrevPos.copy(stepCurrPos);
      stepPrevQuat.copy(stepCurrQuat);
    }
    const blend = 1 - THREE.MathUtils.clamp(accumulator / FIXED, 0, 1);

    // --- Sync visual car (interpolated between fixed steps so motion stays smooth) ---
    interpQuat.copy(stepPrevQuat).slerp(stepCurrQuat, blend);
    carOffset.set(-CHASSIS_OFFSET_LOCAL.x, -CHASSIS_OFFSET_LOCAL.y, -CHASSIS_OFFSET_LOCAL.z)
      .applyQuaternion(interpQuat);
    car.position.lerpVectors(stepPrevPos, stepCurrPos, blend).add(carOffset);
    car.quaternion.copy(interpQuat);

    // --- Wheel visuals: spin, steer, suspension travel ---
    const spinDelta = (forwardSpeed / WHEEL.radius) * Math.min(dt, MAX_STEPS * FIXED);
    for (let i = 0; i < 4; i++) {
      spinGroups[i].rotation.x += spinDelta;
      if (i < 2) steerGroups[i].rotation.y = steerAngle;
      const compression = Math.max(0, vehicle.wheelInfos[i].suspensionRestLength - vehicle.wheelInfos[i].suspensionLength);
      steerGroups[i].position.y = baseY[i] + compression * 0.5; // scaled parent handles units
    }

    state.speedKmh = speedKmh;
    state.rpm = rpm;
    state.gearLabel = gearLabel;
    state.handbrake = input.handbrake;
    state.skid = vehicle.sliding;
    return state;
  };

  const dispose = () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
    }
  };

  return { world, chassisBody, vehicle, engine, update, dispose, input };
}
