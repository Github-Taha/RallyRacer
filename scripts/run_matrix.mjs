import * as THREE from 'three';
import * as CANNON from 'cannon-es';
globalThis.__FORCE_SIGN = parseFloat(process.argv[2]);
const rotArg = parseFloat(process.argv[3]);
import('../src/vehicle.js').then(async ({ createVehicle }) => {
  const stubCar = new THREE.Object3D();
  stubCar.position.set(92.67, -2.17, -91.07);
  stubCar.rotation.y = rotArg;
  stubCar.updateMatrixWorld(true);
  const vc = createVehicle({ car: stubCar, placement: { x: 92.67, y: -1.5147, z: -91.07 } });
  for (let i = 0; i < 120; i++) vc.update(1 / 60);
  vc.input.throttle = 1;
  for (let i = 0; i < 150; i++) vc.update(1 / 60);
  const b = vc.chassisBody;
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(stubCar.quaternion);
  const vFwd = b.velocity.dot(new CANNON.Vec3(fwd.x, fwd.y, fwd.z));
  console.log(`sign=${globalThis.__FORCE_SIGN} rotY=${rotArg} | fwd ${(vFwd*3.6).toFixed(0)} km/h | noseVecY ${fwd.y.toFixed(3)} | dz ${(b.position.z+91.07).toFixed(0)}m`);
  process.exit(0);
});
