import * as THREE from 'three';

// The smart speaker's halo light ring lives in the effects layer, never in the
// static white shell. This keeps its bounds, shared materials, hit tests and
// saved layouts untouched while HA can start and stop the colour cycle.

const SEGMENTS = 48;
const RADIUS = .062;
const TUBE = .006;
const color = new THREE.Color();

export function createHaloRing() {
  const geometry = new THREE.TorusGeometry(RADIUS, TUBE, 10, SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'speaker-halo';
  // Sit just above the recessed top dish (shell tops out at .30, dish rim .316).
  mesh.position.y = .318;
  mesh.raycast = () => {};
  return mesh;
}

export function paintHaloRing(mesh, phase, strength) {
  const material = mesh.material;
  color.setHSL((phase % 1 + 1) % 1, .85, .6);
  material.color.copy(color);
  material.opacity = Math.min(1, strength) * .95;
}
