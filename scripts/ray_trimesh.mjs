import * as THREE from 'three';
import * as CANNON from 'cannon-es';
// replicate the build: make a grass trimesh like the controller does
const t = new THREE.Group();
const mesh = new THREE.Mesh(new THREE.BoxGeometry(20, 4, 20), new THREE.MeshStandardMaterial({ name: 'green' }));
mesh.name = 'grass_hill';
mesh.position.set(-30, 0, 0);
mesh.updateWorldMatrix(true, false);
t.add(mesh);
const g = mesh.geometry;
const pos = g.attributes.position;
const vertices = [];
const e = mesh.matrixWorld.elements;
const v = new THREE.Vector3();
for (let i = 0; i < pos.count; i++) {
  v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mesh.matrixWorld);
  vertices.push(v.x, v.y, v.z);
}
const indices = [];
for (let i = 0; i < g.index.count; i++) indices.push(g.index.getX(i));
const shape = new CANNON.Trimesh(vertices, indices);
const body = new CANNON.Body({ type: CANNON.Body.STATIC, shape });
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.broadphase = new CANNON.SAPBroadphase(world);
body.updateAABB();
world.addBody(body);
world.step(1/60, 1/60, 1);
const r = new CANNON.RaycastResult();
world.rayTest(new CANNON.Vec3(-30, 10, 0), new CANNON.Vec3(-30, -5, 0), r);
console.log('body.aabb lower', body.aabb.lowerBound.toString());
console.log('body.aabb upper', body.aabb.upperBound.toString());
console.log('ray hit body?', r.body ? r.body.id : 'NONE', 'dist', r.distance);
process.exit(0);
