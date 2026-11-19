import * as CANNON from 'cannon-es';
import * as THREE from 'three';
globalThis.__BODY_YAW = 0;                 // 0 rad, nose-ish identity
globalThis.__FORCE_SIGN = 1;               // forward sign per current code
import('../src/vehicle.js').then(async ({ createVehicle }) => {
  const stubCar = new THREE.Object3D();
  stubCar.position.set(92.67, -2.17, -91.07);
  stubCar.updateMatrixWorld(true);
  const vc = createVehicle({ car: stubCar, placement: { x: 92.67, y: -1.5147, z: -91.07 } });
  const show = (label) => {
    const b = vc.chassisBody;
    console.log(label, 'q', b.quaternion.toString(),
      '| pos', b.position.x.toFixed(1), b.position.y.toFixed(2), b.position.z.toFixed(1),
      '| vel', b.velocity.x.toFixed(1), b.velocity.y.toFixed(2), b.velocity.z.toFixed(1));
  };
  show('spawn        ');
  for (let i = 0; i < 120; i++) vc.update(1 / 60);
  show('after settle ');
  vc.input.throttle = 1;
  for (let i = 0; i < 150; i++) vc.update(1 / 60);
  show('after throttle');
  process.exit(0);
});
