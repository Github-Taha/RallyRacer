import * as CANNON from 'cannon-es';
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.broadphase = new CANNON.NaiveBroadphase();
const groundBody = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane() });
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
groundBody.position.set(0, -1.5147, 0);
world.addBody(groundBody);
world.step(1/60, 1/60, 1);
const src = new CANNON.Vec3(), dst = new CANNON.Vec3();
for (const z of [-500, -200, -100, -50, -10, 0, 2.85, 5, 8, 30, 100, 300]) {
  src.set(92.67, 5, z); dst.set(92.67, -2, z);
  const r = new CANNON.RaycastResult();
  world.rayTest(src, dst, r);
  console.log('z=' + z, 'hit=' + r.isInContact, 'dist=' + r.distance.toFixed(3), 'body=' + (r.body ? r.body.id : 'none'));
}
process.exit(0);
