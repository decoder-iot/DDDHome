import * as THREE from 'three';
import { WALL_H } from '../../core/constants.js';
import { DEVICE_LIGHT_DISTANCE } from './light-balance.js';
import { LINE_SLOTS, LINE_SEGMENTS, lineUniforms, activeLineSources } from './light-lines.js';

// One polar depth map per light source, all sharing a single sampler. Columns
// are elevations and rows are bearings. No extra scene renders per lamp.
// Point lamps get one layer each; every strip gets one layer at its centre
// (midpoint approximation: a strip's two ends may be shadowed slightly late).
const ELEVATIONS = 64, BEARINGS = 512;
const LAYER_SIZE = ELEVATIONS * BEARINGS;
const LINE_RANGE = DEVICE_LIGHT_DISTANCE;
const rays = Array.from({ length: BEARINGS }, (_, i) => {
  const angle = ((i + .5) / BEARINGS - .5) * 2 * Math.PI;
  return { x: Math.cos(angle), z: Math.sin(angle) };
});
const elevation = (dy, distance) => (Math.atan2(dy, distance) / Math.PI + .5) * ELEVATIONS;

// A cut or resize replaces the wall meshes; a drag may only change the
// transform. Check once per floor, not once per light or surface.
const floorProfiles = new WeakMap();
function wallProfile(floor) {
  const cached = floorProfiles.get(floor);
  const walls = floor.children.filter(child => child.userData.kind === 'wall');
  if (cached?.length === walls.length && walls.every((wall, i) => {
    const last = cached[i];
    return last.first === wall.children[0] && last.position.equals(wall.position) && last.yaw === wall.rotation.y;
  })) return cached;
  const profile = walls.map(wall => ({
    first: wall.children[0], position: wall.position.clone(), yaw: wall.rotation.y,
    parts: wall.children.filter(part => !part.userData.wallEdge && !part.userData.wallPickProxy),
  }));
  floorProfiles.set(floor, profile);
  return profile;
}

function drawWall(depth, light, range, wall, ceiling) {
  const tx = Math.cos(wall.yaw), tz = -Math.sin(wall.yaw);
  const x = wall.position.x - light.x, z = wall.position.z - light.z;
  const across = tx * z - tz * x, along = tx * x + tz * z;
  if (Math.abs(across) < .0001 || Math.abs(across) >= range) return;

  // Use the wall's actual solid pieces, including lintels and window sills.
  // The centre plane keeps the illuminated face of the wall out of shadow.
  for (const part of wall.parts) {
    const { width, height } = part.geometry.parameters;
    const center = along + part.position.x;
    const y = wall.position.y + part.position.y;
    const bottom = y - height / 2, top = y + height / 2;
    if (Math.abs(center) > range + width / 2) continue;
    for (let i = 0; i < BEARINGS; i++) {
      const ray = rays[i];
      const distance = across / (tx * ray.z - tz * ray.x);
      if (distance <= 0 || distance >= range) continue;
      if (Math.abs(distance * (tx * ray.x + tz * ray.z) - center) > width / 2) continue;
      // Full-height walls meet the ceiling even for virtual lights placed
      // slightly above it. Half walls and openings keep their true heights.
      const lo = bottom <= .001 ? 0 : Math.floor(elevation(bottom - light.y, distance));
      const hi = top >= ceiling - .001 ? ELEVATIONS : Math.ceil(elevation(top - light.y, distance));
      const value = Math.round(distance * 255 / range);
      const row = i * ELEVATIONS;
      for (let j = row + lo; j < row + hi; j++) depth[j] = Math.min(depth[j], value);
    }
  }
}

const wallDepth = { value: null };
const previous = [];
// Beam slot per visible PointLight (in Three's traversal order).
export const BEAM_SLOTS = 24;
const beamDirs = { value: Array.from({ length: BEAM_SLOTS }, () => new THREE.Vector3(0, -1, 0)) };
const beamCos = { value: new Float32Array(BEAM_SLOTS).fill(-2) };
const beamOuter = { value: new Float32Array(BEAM_SLOTS).fill(-2) };

function allocate(count) {
  wallDepth.value?.dispose();
  const map = new THREE.DataArrayTexture(new Uint8Array(count * LAYER_SIZE), ELEVATIONS, BEARINGS, count);
  map.format = THREE.RedFormat;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.wrapT = THREE.RepeatWrapping;
  wallDepth.value = map;
  previous.length = 0;
}

// Match Three's scene traversal order, including fading lights. All device
// lights are non-shadow-casting siblings; their Map keys can change on All.
export function updateLightOcclusion(home, wallsGroup, camera, state) {
  const lights = home.children.filter(child => child.isPointLight && child.visible && child.layers.test(camera.layers));
  const lines = activeLineSources();
  for (let i = 0; i < BEAM_SLOTS; i++) {
    const beam = lights[i]?.userData.beam;
    if (beam) {
      beamDirs.value[i].set(...beam.dir);
      beamCos.value[i] = beam.cos;
      beamOuter.value[i] = beam.outer ?? beam.cos - .30;
    } else { beamCos.value[i] = -2; beamOuter.value[i] = -2; }
  }
  // Strip layers follow the point-light layers in the shared depth texture.
  for (let i = 0; i < LINE_SLOTS; i++) lineUniforms.uLineLayer.value[i] = lights.length + i;
  const layers = lights.length + lines.length;
  if (!layers) return;
  if (!wallDepth.value || wallDepth.value.image.depth < layers) allocate(THREE.MathUtils.ceilPowerOfTwo(layers));
  const floors = new Map([[state.activeFloorId, wallsGroup]]);
  for (const child of home.children) if (child.userData.isStackedFloor) floors.set(child.userData.floorId, child);
  const profiles = new Map();
  let changed = false;
  const layerProfile = floor => {
    if (!profiles.has(floor)) {
      const ceiling = (floor === wallsGroup ? state : state.floorsStore.find(f => f.id === floor.userData.floorId))?.floorHeight ?? WALL_H;
      profiles.set(floor, { walls: wallProfile(floor), ceiling });
    }
    return profiles.get(floor);
  };
  previous.length = layers;
  for (const [index, light] of lights.entries()) {
    const floor = floors.get(light.userData.floorId) || wallsGroup;
    const { walls, ceiling } = layerProfile(floor);
    const last = previous[index];
    const local = light.position.clone().sub(floor.position);
    if (last?.walls === walls && last.ceiling === ceiling && last.range === light.distance &&
        local.distanceToSquared(last.local) < 1e-8) continue;
    previous[index] = { local, walls, ceiling, range: light.distance };
    const depth = wallDepth.value.image.data.subarray(index * LAYER_SIZE, (index + 1) * LAYER_SIZE);
    depth.fill(255);
    for (const wall of walls) drawWall(depth, local, light.distance, wall, ceiling);
    changed = true;
  }
  for (let j = 0; j < lines.length; j++) {
    const source = lines[j];
    const index = lights.length + j;
    const floor = floors.get(source.floorId) || wallsGroup;
    const { walls, ceiling } = layerProfile(floor);
    const last = previous[index];
    const local = new THREE.Vector3(source.x, source.y, source.z).sub(floor.position);
    if (last?.walls === walls && last.ceiling === ceiling && last.range === LINE_RANGE &&
        local.distanceToSquared(last.local) < 1e-8) continue;
    previous[index] = { local, walls, ceiling, range: LINE_RANGE };
    const depth = wallDepth.value.image.data.subarray(index * LAYER_SIZE, (index + 1) * LAYER_SIZE);
    depth.fill(255);
    for (const wall of walls) drawWall(depth, local, LINE_RANGE, wall, ceiling);
    changed = true;
  }
  if (changed) wallDepth.value.needsUpdate = true;
}

const transmission = /* glsl */ `
  uniform highp sampler2DArray wallDepth;
  uniform vec3 beamDirs[${BEAM_SLOTS}];
  uniform float beamCos[${BEAM_SLOTS}];
  uniform float beamOuter[${BEAM_SLOTS}];
  uniform int uLineCount;
  uniform vec4 uLineShape[${LINE_SLOTS}];
  uniform vec4 uLineExtra[${LINE_SLOTS}];
  uniform vec3 uLineOrigin[${LINE_SLOTS}];
  uniform vec3 uLineAxisX[${LINE_SLOTS}];
  uniform vec3 uLineAxisZ[${LINE_SLOTS}];
  uniform vec3 uLineColor[${LINE_SLOTS}];
  uniform float uLinePower[${LINE_SLOTS}];
  uniform vec3 uLineBeamDir[${LINE_SLOTS}];
  uniform float uLineBeamCos[${LINE_SLOTS}];
  uniform float uLineBeamOuter[${LINE_SLOTS}];
  uniform float uLineBeamSweep[${LINE_SLOTS}];
  uniform int uLineLayer[${LINE_SLOTS}];
  float wallTransmission(vec3 delta, float range, int layer) {
    float radius = length(delta.xz);
    if (radius < 0.001) return 1.0;
    vec2 uv = vec2(atan(delta.y, radius) / PI, atan(delta.z, delta.x) / (2.0 * PI)) + 0.5;
    float barrier = texture(wallDepth, vec3(uv, float(layer))).r * range;
    return mix(1.0, 0.04, smoothstep(0.01, 0.11, radius - barrier));
  }
  // delta is the world-space vector from the light to the surface point; the
  // beam direction is stored in world space as well.
  float beamTransmission(vec3 delta, int layer) {
    float c = beamCos[layer];
    if (c < -1.5) return 1.0;
    float len = length(delta);
    if (len < 0.001) return 1.0;
    float d = dot(delta / len, normalize(beamDirs[layer]));
    return mix(0.03, 1.0, smoothstep(beamOuter[layer], c, d));
  }
  // Rect band centreline path in local XZ: hw/hd half extents, rc corner radius,
  // open 0 none / 1 front (-Z) / 2 right (+X) / 3 back (+Z) / 4 left (-X).
  // Mirrors rectBandPoint in light-lines.js.
  vec2 lineRectPoint(float hw, float hd, float rc, int open, float t) {
    float arc = 1.5707963 * rc;
    float lenF = max(0.0, 2.0 * hw - 2.0 * rc);
    float lenR = max(0.0, 2.0 * hd - 2.0 * rc);
    float lenB = lenF;
    float lenL = lenR;
    float aFR = arc; float aBR = arc; float aBL = arc; float aFL = arc;
    float xF0 = -hw + rc; float xF1 = hw - rc;
    float xB0 = hw - rc; float xB1 = -hw + rc;
    float zR0 = -hd + rc; float zR1 = hd - rc;
    float zL0 = hd - rc; float zL1 = -hd + rc;
    if (open == 1) { lenF = 0.0; aFL = 0.0; aFR = 0.0; zR0 = -hd; zL1 = -hd; lenR += rc; lenL += rc; }
    else if (open == 2) { lenR = 0.0; aFR = 0.0; aBR = 0.0; xF1 = hw; xB0 = hw; lenF += rc; lenB += rc; }
    else if (open == 3) { lenB = 0.0; aBR = 0.0; aBL = 0.0; zR1 = hd; zL0 = hd; lenR += rc; lenL += rc; }
    else if (open == 4) { lenL = 0.0; aBL = 0.0; aFL = 0.0; xF0 = -hw; xB1 = -hw; lenF += rc; lenB += rc; }
    float total = lenF + aFR + lenR + aBR + lenB + aBL + lenL + aFL;
    float u = fract(t) * max(total, 0.00001);
    if (u < lenF) return vec2(xF0 + u, -hd);
    u -= lenF;
    if (u < aFR) { float a = -1.5707963 + (rc > 0.0 ? u / rc : 0.0); return vec2(hw - rc + rc * cos(a), -hd + rc + rc * sin(a)); }
    u -= aFR;
    if (u < lenR) return vec2(hw, zR0 + u);
    u -= lenR;
    if (u < aBR) { float a = rc > 0.0 ? u / rc : 0.0; return vec2(hw - rc + rc * cos(a), hd - rc + rc * sin(a)); }
    u -= aBR;
    if (u < lenB) return vec2(xB0 - u, hd);
    u -= lenB;
    if (u < aBL) { float a = 1.5707963 + (rc > 0.0 ? u / rc : 0.0); return vec2(-hw + rc + rc * cos(a), hd - rc + rc * sin(a)); }
    u -= aBL;
    if (u < lenL) return vec2(-hw, zL0 - u);
    u -= lenL;
    float a = 3.1415926 + (rc > 0.0 ? u / rc : 0.0);
    return vec2(-hw + rc + rc * cos(a), -hd + rc + rc * sin(a));
  }
  // Fixture-local XZ offset of a strip sample at t in [0, 1).
  vec2 lineLocalAt(int i, float t) {
    vec4 s = uLineShape[i];
    vec4 e = uLineExtra[i];
    if (s.x < 0.5) {
      return vec2((t - 0.5) * s.y, 0.0);
    } else if (s.x < 1.5) {
      float hw = max(0.01, s.y * 0.5 - 0.03);
      float hd = max(0.01, s.z * 0.5 - 0.03);
      float rc = clamp(e.x, 0.0, min(hw, hd));
      return lineRectPoint(hw, hd, rc, int(e.y + 0.5), t);
    }
    float angle = 6.2831853 * t;
    float rz = s.z > 0.0 ? s.z : s.y;
    return vec2(cos(angle) * s.y, sin(angle) * rz);
  }
  // World-space point on a strip at t in [0, 1): local XZ offsets are mapped
  // with the fixture's 3D pose axes (uLineAxisX/uLineAxisZ), so vertical wall
  // strips and tilted runs sample the exact same centreline as the CPU mirror.
  vec3 linePointAt(int i, float t) {
    vec2 p = lineLocalAt(i, t);
    return uLineOrigin[i] + uLineAxisX[i] * p.x + uLineAxisZ[i] * p.y;
  }
`;
const pointInfo = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
const lineLoop = /* glsl */ `
  #if defined( RE_Direct )
    for ( int lineIndex = 0; lineIndex < ${LINE_SLOTS}; lineIndex ++ ) {
      if ( lineIndex >= uLineCount ) break;
      float lineWeight = uLinePower[ lineIndex ] / ${LINE_SEGMENTS}.0;
      if ( lineWeight <= 0.00001 ) continue;
      vec3 lineRadiance = uLineColor[ lineIndex ] * lineWeight;
      float lineBeamCut = uLineBeamCos[ lineIndex ];
      float lineBeamLo = uLineBeamOuter[ lineIndex ];
      float lineBeamSweep = uLineBeamSweep[ lineIndex ];
      vec3 lineBeamDir = normalize( uLineBeamDir[ lineIndex ] );
      int lineLayer = uLineLayer[ lineIndex ];
      for ( int sampleIndex = 0; sampleIndex < ${LINE_SEGMENTS}; sampleIndex ++ ) {
        float sampleT = ( float( sampleIndex ) + 0.5 ) / ${LINE_SEGMENTS}.0;
        vec2 sampleLocal = lineLocalAt( lineIndex, sampleT );
        vec3 sampleWorld = uLineOrigin[ lineIndex ] + uLineAxisX[ lineIndex ] * sampleLocal.x + uLineAxisZ[ lineIndex ] * sampleLocal.y;
        vec3 sampleView = ( viewMatrix * vec4( sampleWorld, 1.0 ) ).xyz;
        vec3 toSampleView = sampleView - geometryPosition;
        float sampleDistance = length( toSampleView );
        if ( sampleDistance < 0.0001 ) continue;
        float atten = getDistanceAttenuation( sampleDistance, ${LINE_RANGE.toFixed(1)}, 2.0 );
        if ( atten <= 0.00001 ) continue;
        vec3 deltaWorld = -toSampleView * mat3( viewMatrix );
        float cut = wallTransmission( deltaWorld, ${LINE_RANGE.toFixed(1)}, lineLayer );
        if ( lineBeamCut > -1.5 ) {
          vec3 sampleBeamDir = lineBeamDir;
          // Loop sweep (rect / ring only): tilt this sample's cone axis from
          // the face normal toward the loop centre (+) or away from it (-),
          // using the band's inward normal in the fixture's local XZ plane.
          if ( abs( lineBeamSweep ) > 0.0001 && uLineShape[ lineIndex ].x > 0.5 ) {
            vec2 ahead = lineLocalAt( lineIndex, sampleT + 0.004 );
            vec2 tangent = ahead - sampleLocal;
            float tlen = length( tangent );
            if ( tlen > 0.00001 ) {
              vec2 inward = vec2( -tangent.y, tangent.x ) / tlen;
              if ( dot( inward, -sampleLocal ) < 0.0 ) inward = -inward;
              vec3 worldInward = uLineAxisX[ lineIndex ] * inward.x + uLineAxisZ[ lineIndex ] * inward.y;
              sampleBeamDir = normalize( lineBeamDir * cos( lineBeamSweep ) + worldInward * sin( lineBeamSweep ) );
            }
          }
          float beamDot = dot( deltaWorld / sampleDistance, sampleBeamDir );
          cut *= mix( 0.03, 1.0, smoothstep( lineBeamLo, lineBeamCut, beamDot ) );
        }
        if ( cut <= 0.0001 ) continue;
        IncidentLight lineIncident;
        lineIncident.direction = toSampleView / sampleDistance;
        lineIncident.color = lineRadiance * ( atten * cut );
        lineIncident.visible = true;
        RE_Direct( lineIncident, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      }
    }
  #endif
`;
const lighting = THREE.ShaderChunk.lights_fragment_begin.replace(pointInfo, pointInfo + /* glsl */ `
  if (directLight.visible) {
    vec3 beamDelta = (geometryPosition - pointLight.position) * mat3(viewMatrix);
    directLight.color *= beamTransmission(beamDelta, UNROLLED_LOOP_INDEX) *
      wallTransmission(beamDelta, pointLight.distance, UNROLLED_LOOP_INDEX);
  }
`) + lineLoop;

const lineUniformKeys = Object.keys(lineUniforms);

// A subclass keeps the hook on selection/finish clones without changing
// Three's global shader chunks or the application's other renderers.
export class InteriorMaterial extends THREE.MeshStandardMaterial {
  onBeforeCompile(shader) {
    shader.uniforms.wallDepth = wallDepth;
    shader.uniforms.beamDirs = beamDirs;
    shader.uniforms.beamCos = beamCos;
    shader.uniforms.beamOuter = beamOuter;
    for (const key of lineUniformKeys) shader.uniforms[key] = lineUniforms[key];
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_pars_begin>', '#include <lights_pars_begin>\n' + transmission)
      .replace('#include <lights_fragment_begin>', lighting);
  }
}
