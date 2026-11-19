import * as CANNON from 'cannon-es';
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
const groundBody = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane() });
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
groundBody.position.set(0, -1.5147, 0);
world.addBody(groundBody);
world.step(1/60, 1/60, 1);
console.log('plane aabb lower', groundBody.aabb.lowerBound.toString());
console.log('plane aabb upper', groundBody.aabb.upperBound.toString());
for (const z of [0, 1, 5]) {
  const from = new CANNON.Vec3(92.67, 5, z), to = new CANNON.Vec3(92.67, -2, z);
  const ray = new CANNON.Ray(from, to);
  const r = new CANNON.RaycastResult();
  const res = ray.intersectWorld(world, {}, r);
  console.log('z=' + z, 'intersectWorld ->', res && res.hasHit, 'body', r.body ? r.body.id : 'none', 'dist', r.distance);
}
process.exit(0);
