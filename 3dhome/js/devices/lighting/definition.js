// Lighting presets. `light` is the model-level source contract read by
// domain/devices/light-profile.js; geometry lives in models.js. `origin.drop`
// is metres below the device origin at scale 1 (negative = above it).
// `face` is the local emitting-face normal: the beam axis after the fixture's
// 3D pose is applied (default [0, -1, 0], straight down). `beam` carries only
// the cone width; aim comes from the pose, never from a separate pitch.
export const lights = [
  { id: 'ceiling-light', name: '吸顶灯', category: 'lighting', type: 'light', mount: 'ceiling', icon: '◉',
    light: { form: 'ceiling', shape: 'point', origin: { drop: .115 }, face: [0, -1, 0], power: 1, beam: null },
    card: 'ceiling', bounds: [-.09, 0], detail: '边长 56 cm' },
  // Round 9 cm emitting disc sampled by the same 48-point fragment integrator
  // as the strips: colour, 3-D pose, cone angle and beam sweep share one path.
  { id: 'downlight', name: '筒/射灯', category: 'lighting', type: 'light', mount: 'ceiling', icon: '◎',
    light: { form: 'downlight', shape: 'ring', size: { r: .045 }, origin: { drop: .08 }, face: [0, -1, 0], power: 1, beam: { angle: 60 } },
    card: 'spot', bounds: [-.055, 0], detail: '直径 16 cm' },
  { id: 'pendant-light', name: '吊灯', category: 'lighting', type: 'light', mount: 'ceiling', icon: '♧',
    aliases: ['pendant-light-oak'],
    light: { form: 'pendant', shape: 'point', origin: { drop: .735 }, face: [0, -1, 0], power: 1, beam: null },
    card: 'light', bounds: [-.71, 0], detail: '直径 56 cm' },
  // Strips keep a fixed 6 cm cross-section: `span` gives their local X/Z half
  // extents (metres at scale 1) so the installation range can follow the 3-D
  // pose, and `fixedY` pins the thickness regardless of scale.y.
  { id: 'light-strip', name: '灯带', category: 'lighting', type: 'light', mount: 'ceiling', icon: '━',
    light: { form: 'strip', shape: 'line', origin: { drop: .078 }, face: [0, -1, 0], power: 1, beam: null },
    card: 'strip', bounds: [-.053, 0], span: { x: .5, z: .03, fixedY: true }, detail: '长度 100 cm' },
  // Closed band driven by a single light entity, resizable in width/depth.
  // The 6 cm strip cross-section stays fixed; dev.light.radius rounds the
  // corners (up to a circle / stadium) and dev.light.openSide omits one side.
  { id: 'loop-light-strip', name: '矩形/圆形灯带', category: 'lighting', type: 'light', mount: 'ceiling', icon: '▢',
    light: { form: 'strip', shape: 'rect', origin: { drop: .078 }, face: [0, -1, 0], power: 1, beam: null },
    card: 'loop-strip', bounds: [-.053, 0], span: { x: .5, z: .5, fixedY: true }, detail: '外框 100 × 100 cm · 可圆角 / 三边' },
  // The table lamp's diffuser sits 0.28 m above its base (negative drop).
  { id: 'table-lamp', name: '台灯', category: 'lighting', type: 'light', mount: 'floor', height: .75, icon: '☀',
    light: { form: 'table', shape: 'point', origin: { drop: -.28 }, face: [0, -1, 0], power: 1, beam: null },
    card: 'table-lamp', bounds: [0, .45], detail: '桌面 · 高 45 cm · 灯罩直径 22 cm' },
];
