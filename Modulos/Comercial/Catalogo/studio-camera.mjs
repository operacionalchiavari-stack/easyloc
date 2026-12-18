// Fits all eight world-space corners, including depth, to the current viewport.
// THREE is supplied by the editor so this also works with its local import map.
export function fitCameraToBox(THREE, camera, box, direction, padding = 1.3){
  if(box.isEmpty()) return null;
  const target = box.getCenter(new THREE.Vector3());
  const backward = direction.clone().normalize();
  if(backward.lengthSq() === 0) backward.set(1, .8, 1).normalize();
  const right = new THREE.Vector3().crossVectors(camera.up, backward).normalize();
  const up = new THREE.Vector3().crossVectors(backward, right).normalize();
  const tanY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
  const tanX = tanY * Math.max(camera.aspect, .01);
  let distance = .8;
  for(const x of [box.min.x, box.max.x]) for(const y of [box.min.y, box.max.y]) for(const z of [box.min.z, box.max.z]){
    const point = new THREE.Vector3(x, y, z).sub(target);
    const depth = point.dot(backward);
    distance = Math.max(distance, depth + Math.abs(point.dot(right)) * padding / tanX,
      depth + Math.abs(point.dot(up)) * padding / tanY, depth + camera.near * 2);
  }
  camera.position.copy(target).addScaledVector(backward, distance);
  camera.far = Math.max(6000, distance + box.getSize(new THREE.Vector3()).length() * 2);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return target;
}
