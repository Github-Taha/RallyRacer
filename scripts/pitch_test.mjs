import * as THREE from 'three';
import { createVehicle } from '../src/vehicle.js';

const mk = (rotY) => {
  const stubCar = new THREE.Object3D();
  stubCar.position.set(92.67, -2.17, -91.07);
  stubCar.rotation.y = rotY;
  stubCar.updateMatrixWorld(true);
  return stubCar;
};

const run = (label, rotY, sign) => {
  // patch sign via engine mode? No — sign is inside vehicle.js; hack: monkeypatch applyEngineForce? Simpler: measure with current code only, both rotations.
  const stubCar = mk(rotY);
  const vc = createVehicle({ car: stubCar, placement: { x: 92.67, y: -1.5147, z: -91.07 } });
  for (let i = 0; i < 120; i++) vc.update(1 / 60);   // settle
  vc.input.throttle = 1;
  for (let i = 0; i < 180; i++) vc.update(1 / 60);   // 3s full throttle
  const b = vc.chassisBody;
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(stubCar.quaternion);
  const vForward = b.velocity.dot(new CANNON_Vec3(fwd.x, fwd.y, fwd.z));
  console.log(label,
    'fwdSpeed', (vForward * 3.6).toFixed(0), 'km/h',
    '| noseY', fwd.y.toFixed(3),
    '| posEnd z', b.position.z.toFixed(1));
  process.exitCode = 0;
};
// need CANNON Vec3
import * as CANNON from 'cannon-es';
const CANNON_Vec3 = CANNON.Vec3;
run('rotY=0   ', 0, 1);
run('rotY=PI  ', Math.PI, 1);
process.exit(0);
