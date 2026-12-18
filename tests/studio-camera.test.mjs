import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fitCameraToBox } from '../Modulos/Comercial/Catalogo/studio-camera.mjs';

for(const aspect of [2.1, 1, .45]) for(const direction of [[.72,.58,.82], [0,1,.001], [-1,.3,1]]){
  test(`enquadra composição deslocada e alta, aspecto ${aspect}, direção ${direction}`, () => {
    const camera = new THREE.PerspectiveCamera(38, aspect, .01, 200);
    const box = new THREE.Box3(new THREE.Vector3(12,0,-18), new THREE.Vector3(19,7,-16));
    const target = fitCameraToBox(THREE, camera, box, new THREE.Vector3(...direction));
    const center = target.clone().project(camera);
    assert.ok(Math.abs(center.x) < 1e-8 && Math.abs(center.y) < 1e-8);
    for(const x of [box.min.x,box.max.x]) for(const y of [box.min.y,box.max.y]) for(const z of [box.min.z,box.max.z]){
      const point = new THREE.Vector3(x,y,z).project(camera);
      assert.ok(Math.abs(point.x) <= 1/1.3 + 1e-8 && Math.abs(point.y) <= 1/1.3 + 1e-8);
      assert.ok(point.z > -1 && point.z < 1);
    }
  });
}
test('cena vazia não altera a câmera', () => {
  const camera = new THREE.PerspectiveCamera();
  assert.equal(fitCameraToBox(THREE, camera, new THREE.Box3(), new THREE.Vector3(1,1,1)), null);
  assert.deepEqual(camera.position.toArray(), [0,0,0]);
});
