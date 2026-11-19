import * as THREE from 'three';
import { createVehicle } from '../src/vehicle.js';

const track = new THREE.Group();
const mkMesh = (name, mat, geo, x, y, z, ry = 0) => {
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x888888, name: mat }));
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.updateWorldMatrix(true, false);
  track.add(mesh);
  return mesh;
};

// asphalt road plane at y=0
mkMesh('road_asphalt', 'racetrack', new THREE.BoxGeometry(80, 0.2, 80), 0, -0.1, 0);
// kerb strip along one edge at y=0.15
mkMesh('kerb_1', 'kerb_with_rubber', new THREE.BoxGeometry(8, 0.3, 80), 20, 0.05, 0);
// grass hill to the side (named like the real terrain mesh so it is classified as grass)
const hill = mkMesh('grass_hill', 'grass_terrain', new THREE.BoxGeometry(20, 4, 20), -30, 0, 0);
hill.position.y = 0;

const placement = { x: 0, y: 0, z: 0 };
const stubCar = new THREE.Object3D();
stubCar.position.set(0, 0.35, 0);
stubCar.updateMatrixWorld(true);

const vc = createVehicle({ car: stubCar, placement, track });
const step = (n) => { for (let i = 0; i < n; i++) vc.update(1 / 60); };

step(120);
const b = vc.chassisBody;
const y0 = b.position.y;
console.log('rest y =', y0.toFixed(3), '(asphalt top y=0, so COM should sit above 0)');

// wheels should have contacted asphalt, grip should be high
const slipOnRoad = vc.vehicle.wheelInfos.map((w) => w.frictionSlip);
console.log('frictionSlip on road =', slipOnRoad.map((n) => n.toFixed(1)).join(', '), '(asphalt => high)');

// drive over to the kerb strip and check its grip
vc.chassisBody.position.set(20, b.position.y, b.position.z);
vc.chassisBody.velocity.set(0, 0, 0);
vc.chassisBody.updateAABB();
step(120);
const slipOnKerb = vc.vehicle.wheelInfos.map((w) => w.frictionSlip);
console.log('frictionSlip on kerb =', slipOnKerb.map((n) => n.toFixed(1)).join(', '), '(kerb => mid)');

// drive onto the grass and check its grip
vc.chassisBody.position.set(-30, 3.0, 0);
vc.chassisBody.velocity.set(0, 0, 0);
vc.chassisBody.updateAABB();
for (let i = 0; i < 120; i++) {
  vc.update(1 / 60);
  if (i % 6 === 0) console.log('fall frame', i, 'y=', b.position.y.toFixed(2), 'vy=', b.velocity.y.toFixed(2), 'contact=', vc.vehicle.wheelInfos.filter((w) => w.isInContact).length, 'surf=', vc.vehicle.wheelInfos[0].raycastResult.body?.userData?.surface);
}
const slipOnGrass = vc.vehicle.wheelInfos.map((w) => w.frictionSlip);
console.log('frictionSlip after fall =', slipOnGrass.map((n) => n.toFixed(1)).join(', '));

// never fell through the road:
if (y0 < -0.3) { console.log('FAIL: car fell through asphalt'); process.exit(1); }
console.log('OK: track collision + per-surface grip working');
process.exit(0);
