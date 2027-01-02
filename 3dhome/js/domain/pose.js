// Shared 3D pose math for device models. Euler order YXZ matches three.js:
// R = Ry(rotY) * Rx(rotX) * Rz(rotZ). `rotY` is the plan yaw; `rotX` tilts the
// fixture forwards/backwards around its local X axis; `rotZ` rolls it around
// its local Z axis (used to stand a strip or ring up against a wall).
// Angles are radians, matching the stored `rotY` convention.

/** World-space images of the local X/Y/Z unit axes. */
export function poseBasis(rotX = 0, rotY = 0, rotZ = 0) {
  const x = Number.isFinite(rotX) ? rotX : 0;
  const y = Number.isFinite(rotY) ? rotY : 0;
  const z = Number.isFinite(rotZ) ? rotZ : 0;
  const cy = Math.cos(y), sy = Math.sin(y);
  const cx = Math.cos(x), sx = Math.sin(x);
  const cz = Math.cos(z), sz = Math.sin(z);
  return Object.freeze({
    x: Object.freeze([cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz]),
    y: Object.freeze([-cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz]),
    z: Object.freeze([sy * cx, -sx, cy * cx]),
  });
}

/** Rotate a local vector into world space using a basis from poseBasis. */
export function basisVector(basis, vector) {
  const [vx, vy, vz] = vector;
  return [
    basis.x[0] * vx + basis.y[0] * vy + basis.z[0] * vz,
    basis.x[1] * vx + basis.y[1] * vy + basis.z[1] * vz,
    basis.x[2] * vx + basis.y[2] * vy + basis.z[2] * vz,
  ];
}
