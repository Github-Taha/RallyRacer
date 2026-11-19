// Headless physics verification — runs the actual vehicle controller with a stub car.
import * as THREE from 'three';
import { createVehicle } from '../src/vehicle.js';

const stubCar = new THREE.Object3D();
stubCar.position.set(92.67, -2.17, -91.07);
stubCar.rotation.y = 0; // nose toward world +Z, matching main.js
stubCar.updateMatrixWorld(true);

const placement = { x: 92.67, y: -1.5147, z: -91.07 };
const vc = createVehicle({ car: stubCar, placement });

const step = (n) => { for (let i = 0; i < n; i++) vc.update(1 / 60); };
const report = (label) => {
  const s = vc.update; // placeholder (never called)
};

const log = (label) => {
  const b = vc.chassisBody;
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(stubCar.quaternion);
  const vFwd = b.velocity.x * fwd.x + b.velocity.y * fwd.y + b.velocity.z * fwd.z;
  const e = new THREE.Euler().setFromQuaternion(stubCar.quaternion, 'YXZ');
  console.log(label.padEnd(30),
    'speed', (Math.abs(vFwd) * 3.6).toFixed(1).padStart(6), 'km/h',
    '| pos', [b.position.x.toFixed(1), b.position.y.toFixed(2), b.position.z.toFixed(1)].join(','),
    '| pitch/roll', (e.x * 180 / Math.PI).toFixed(0) + '/' + (e.z * 180 / Math.PI).toFixed(0),
    '| wheelsOnGround', vc.vehicle.numWheelsOnGround,
    '| gear', vc.engine.gearLabel());
};

step(180); log('settled (3s idle)');
const log2 = (n,label) => { for (let i=0;i<n;i++){ vc.update(1/60); } log(label); };

// --- Full throttle from standstill ---
vc.input.throttle = 1;
step(60); log('throttle 1s');
log2(60, 'throttle 2s');
log2(60, 'throttle 3s');
log2(60, 'throttle 4s');
for (let i = 0; i < 90; i++) {
  vc.update(1 / 60);
  if (i % 10 === 0 || (i > 65 && i < 75)) {
    const b = vc.chassisBody;
    const w = vc.vehicle.wheelInfos;
    console.log('i=' + i, 'z=' + b.position.z.toFixed(2), 'y=' + b.position.y.toFixed(2),
      'hits=' + w.map((x) => x.raycastResult.isInContact ? '1' : '0').join(''),
      'len=' + w.map((x) => x.suspensionLength.toFixed(2)).join(','),
      'force=' + w.map((x) => x.suspensionForce.toFixed(0)).join(','),
      'vy=' + b.velocity.y.toFixed(1), b.quaternion.toArray().map((n) => +n.toFixed(2)).join(','));
  }
}

// --- Reproduce: accelerate to >50 km/h, then brake ---
log2(180, 'throttle 3s');
vc.input.throttle = 0; vc.input.brake = 1;
for (let i = 0; i < 90; i++) {
  vc.update(1 / 60);
  if (i % 15 === 0) log('braking +' + Math.round(i / 60 * 1000) + 'ms');
}

// --- Reverse: hold Down from standstill → reverse gas ---
vc.input.brake = 1;
const p0 = vc.chassisBody.position.clone();
const fwdBefore = new THREE.Vector3(0, 0, 1).applyQuaternion(stubCar.quaternion);
step(60 * 2);
const deltaAlongFwd = (vc.chassisBody.position.x - p0.x) * fwdBefore.x
  + (vc.chassisBody.position.z - p0.z) * fwdBefore.z;
console.log('reverse 2s: displacement along car forward =', deltaAlongFwd.toFixed(1), 'm (should be negative)');
console.log('gear =', vc.engine.gearLabel());

// --- Up pressed while reversing = brake for the backward motion, then forward ---
vc.input.brake = 0; vc.input.throttle = 1;
step(60 * 2); log('forward again, 2s');
vc.input.handbrake = true; vc.input.throttle = 0;
step(30); console.log('handbrake: rear frictionSlip =', vc.vehicle.wheelInfos[2].frictionSlip.toFixed(2), 'rear brake =', vc.vehicle.wheelInfos[2].brake);
vc.input.handbrake = false;
step(60); log('handbrake released, 1s');

// --- Steering geometry check ---
vc.input.steer = 1; // ArrowLeft
for (let i = 0; i < 30; i++) vc.update(1 / 60);
const e = new THREE.Euler().setFromQuaternion(stubCar.quaternion, 'YXZ');
console.log('ArrowLeft for 0.5s => yaw', (e.y * 180 / Math.PI).toFixed(1) + '° (steering sign)');
vc.input.steer = 0;

process.exit(0);
