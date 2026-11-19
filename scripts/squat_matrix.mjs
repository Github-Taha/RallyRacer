import * as THREE from 'three';
import * as CANNON from 'cannon-es';
globalThis.__BODY_YAW = parseFloat(process.argv[2]);
globalThis.__FORCE_SIGN = parseFloat(process.argv[3]);
import('../src/vehicle.js').then(async ({ createVehicle }) => {
  const stubCar = new THREE.Object3D();
  stubCar.position.set(92.67, -2.17, -91.07);
  stubCar.rotation.y = globalThis.__BODY_YAW;
  stubCar.updateMatrixWorld(true);
  const vc = createVehicle({ car: stubCar, placement: { x: 92.67, y: -1.5147, z: -91.07 } });
  const noseVec = () => new THREE.Vector3(0, 0, 1).applyQuaternion(stubCar.quaternion);
  const speed = () => {
    const b = vc.chassisBody;
    const fwd = noseVec();
    return b.velocity.dot(new CANNON.Vec3(fwd.x, fwd.y, fwd.z)) * 3.6;
  };
  const sample = () => ({ v: +speed().toFixed(1), n: +noseVec().y.toFixed(3) });
  for (let i = 0; i < 180; i++) vc.update(1 / 60);
  const settled = sample();
  vc.input.throttle = 1;
  for (let i = 0; i < 180; i++) vc.update(1 / 60);
  const accel = sample();
  vc.input.throttle = 0; vc.input.brake = 1;
  for (let i = 0; i < 90; i++) vc.update(1 / 60);
  const braking = sample();
  console.log(`yaw=${globalThis.__BODY_YAW} sign=${globalThis.__FORCE_SIGN} | settled`, JSON.stringify(settled), 'accel', JSON.stringify(accel), 'braking', JSON.stringify(braking),
    '| squat Δn', (accel.n - settled.n).toFixed(3), 'dive Δn', (braking.n - settled.n).toFixed(3));
  process.exit(0);
});
