import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import('../src/vehicle.js').then(async ({ createVehicle }) => {
  const stubCar = new THREE.Object3D();
  stubCar.position.set(92.67, -2.17, -91.07);
  stubCar.rotation.y = Math.PI;
  stubCar.updateMatrixWorld(true);
  const vc = createVehicle({ car: stubCar, placement: { x: 92.67, y: -1.5147, z: -91.07 } });
  for (let i = 0; i < 180; i++) vc.update(1 / 60);
  const dump = (label) => {
    const b = vc.chassisBody;
    console.log(label,
      'y', b.position.y.toFixed(2),
      'vel', b.velocity.z.toFixed(2),
      'wheels', vc.vehicle.wheelInfos.map(w =>
        `len=${w.suspensionLength.toFixed(2)} F=${w.suspensionForce.toFixed(0)} skid=${w.skidInfo.toFixed(2)} contact=${w.isInContact?1:0}`
      ).join(' | '));
  };
  dump('settled  ');
  vc.input.throttle = 1;
  for (let i = 0; i < 30; i++) vc.update(1 / 60);
  dump('throttle ');
  for (let i = 0; i < 150; i++) vc.update(1 / 60);
  dump('throttle2');
  process.exit(0);
});
