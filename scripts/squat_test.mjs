import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import('../src/vehicle.js').then(async ({ createVehicle }) => {
  const stubCar = new THREE.Object3D();
  stubCar.position.set(92.67, -2.17, -91.07);
  stubCar.rotation.y = Math.PI; stubCar.updateMatrixWorld(true);
  const vc = createVehicle({ car: stubCar, placement: { x: 92.67, y: -1.5147, z: -91.07 } });
  const noseY = () => new THREE.Vector3(0, 0, 1).applyQuaternion(stubCar.quaternion).y;
  for (let i = 0; i < 120; i++) vc.update(1 / 60);
  console.log('settled      noseY', noseY().toFixed(3));
  vc.input.throttle = 1;
  for (let i = 0; i < 180; i++) vc.update(1 / 60);
  console.log('accel        noseY', noseY().toFixed(3));
  vc.input.throttle = 0; vc.input.brake = 1;
  for (let i = 0; i < 90; i++) vc.update(1 / 60);
  console.log('braking      noseY', noseY().toFixed(3));
  for (let i = 0; i < 400 && vc.input.brake; i++) {
    vc.update(1 / 60);
    if (vc.chassisBody.velocity.length() < 0.3) break;
  }
  vc.input.brake = 1; // keep holding → reverse gas from standstill
  for (let i = 0; i < 120; i++) vc.update(1 / 60);
  console.log('reverse gas  noseY', noseY().toFixed(3));
  process.exit(0);
}).catch(e => { console.error(e); process.exit(1); });
