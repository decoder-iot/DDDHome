import { state } from '../../core/state/state.js';
import { $, inputAngleRad, displayAngleDeg, toast } from '../../ui/utils.js';
import { deviceInstallationRange, deviceModel, deviceModelSelectGroups, deviceScaleYLimit, isWaterHeater, templateHeight } from '../../domain/devices/device-presentation.js';
import { lightProfile } from '../../domain/devices/light-profile.js';
import { transactDeviceOrganization } from '../../core/history/device-organization-history.js';
import { createLabelFields } from './device-label-fields.js';
import { syncEditorField, commitEditorField, showFieldError } from '../editor-drafts.js';
import { canEditKind } from '../canvas-layers.js';
import { WALL_H } from '../../core/constants.js';
import { metricBindingsOf, metricSpecFor, primaryEntityId } from '../../domain/devices/metric-device.js';
import { initSensorIconPanel, syncSensorIconPanel } from './sensor-icon-panel.js';

const SHAPE_NAMES = { point: '点光源', line: '线光源', rect: '矩形环光', ring: '环形光' };
const current = () => state.devices.find(device => device.id === state.selectedDeviceId);
const enabled = () => canEditKind('device') && !!current();
// .1 is the minimum normal handle scale. Never rewrite old or custom layouts on load.
const canRestoreHeight = device => deviceModel(device.modelId) && device.scale?.y < .1 &&
  deviceScaleYLimit(device.modelId, device.y, state.floorHeight ?? WALL_H) >= 1;
let labels, fields, model, rotationField;
let beamField, beamAngle, beamReset, beamOff, beamHint, beamSweepField, beamSweep;
let loopField, loopRadius, loopRadiusRange, loopOpen, loopHint;
let poseField, poseYaw, posePitch, poseRoll, poseHint;
export function initDeviceInspector(advanced, onModelChange) {
  fields = document.createElement('div'); fields.className = 'device-presentation-fields device-config-only';
  fields.innerHTML = `<div class="device-layer-notice" hidden>无法编辑此设备，请在顶部「图层」检查显示、锁定和冻结状态。</div>
    <div class="field"><label for="device-model">模型</label><select id="device-model"></select>
      <p class="field-hint" id="device-model-source"></p></div>
    <div class="field"><label for="dev-y">安装高度（米）</label><input id="dev-y" type="number" step="0.001">
      <div hidden><button type="button" class="btn" id="device-restore-height" title="只恢复模型的默认高度，保留安装位置、宽度和深度">恢复模型高度</button></div>
    </div>
    <div class="field device-beam-field" id="device-beam-field">
      <label for="device-beam-angle">光束角（°）</label>
      <input id="device-beam-angle" type="number" min="1" max="180" step="1">
      <div class="field device-beam-sweep-field" id="device-beam-sweep-field" hidden>
        <label for="device-beam-sweep">光束收放（°）</label>
        <input id="device-beam-sweep" type="number" min="-85" max="85" step="1" placeholder="0">
        <p class="field-hint">正值内收：各点光束向轴线聚拢（重点照明）；负值外放：沿轴线方向散开；0 沿发光面法线</p>
      </div>
      <p class="field-hint" id="device-beam-hint"></p>
      <div class="device-beam-actions">
        <button type="button" class="btn" id="device-beam-reset" hidden>恢复模型默认</button>
        <button type="button" class="btn" id="device-beam-off" hidden>设为全向</button>
      </div>
    </div>
    <div class="field device-loop-field" id="device-loop-field" hidden>
      <label>灯带形状</label>
      <div class="device-loop-row">
        <label for="device-loop-radius">圆角 R（米）</label>
        <input id="device-loop-radius" type="number" min="0" step="0.01">
      </div>
      <input id="device-loop-radius-range" type="range" min="0" max="0.5" step="0.01" aria-label="圆角半径滑块">
      <div class="device-loop-row">
        <label for="device-loop-open">取消一边（三边灯带）</label>
        <select id="device-loop-open">
          <option value="none">不取消</option>
          <option value="front">前边（-Z）</option>
          <option value="back">后边（+Z）</option>
          <option value="left">左边（-X）</option>
          <option value="right">右边（+X）</option>
        </select>
      </div>
      <p class="field-hint" id="device-loop-hint"></p>
    </div>
    <div class="field device-pose-field" id="device-pose-field" hidden>
      <label>姿态（度）</label>
      <div class="device-pose-grid">
        <label for="device-pose-yaw">朝向</label>
        <label for="device-pose-pitch">前后倾</label>
        <label for="device-pose-roll">左右倾</label>
        <input id="device-pose-yaw" type="number" step="any">
        <input id="device-pose-pitch" type="number" step="any">
        <input id="device-pose-roll" type="number" step="any">
      </div>
      <div class="device-pose-actions">
        <button type="button" class="btn" data-pose="level">水平</button>
        <button type="button" class="btn" data-pose="vertical">竖贴墙</button>
        <button type="button" class="btn" data-pose="face">面贴墙</button>
      </div>
      <p class="field-hint" id="device-pose-hint"></p>
    </div>`;
  $('device-availability').after(fields);
  $('device-restore-height').addEventListener('click', () => {
    const device = current();
    if (!enabled() || !canRestoreHeight(device)) return;
    transactDeviceOrganization('恢复模型高度', () => { device.scale = { ...device.scale, y: 1 }; });
  });
  beamField = $('device-beam-field');
  beamAngle = $('device-beam-angle');
  beamReset = $('device-beam-reset');
  beamOff = $('device-beam-off');
  beamHint = $('device-beam-hint');
  beamSweepField = $('device-beam-sweep-field');
  beamSweep = $('device-beam-sweep');
  beamAngle.addEventListener('change', commitBeam);
  beamSweep.addEventListener('change', commitBeamSweep);
  beamReset.addEventListener('click', resetBeam);
  beamOff.addEventListener('click', () => setBeamOverride(null));
  loopField = $('device-loop-field');
  loopRadius = $('device-loop-radius');
  loopRadiusRange = $('device-loop-radius-range');
  loopOpen = $('device-loop-open');
  loopHint = $('device-loop-hint');
  loopRadius.addEventListener('change', () => commitLoopRadius(loopRadius.value));
  loopRadiusRange.addEventListener('input', () => { loopRadius.value = loopRadiusRange.value; });
  loopRadiusRange.addEventListener('change', () => commitLoopRadius(loopRadiusRange.value));
  loopOpen.addEventListener('change', () => {
    const device = current();
    if (!enabled() || device?.type !== 'light') return;
    updateLightOverrides({ openSide: loopOpen.value === 'none' ? undefined : loopOpen.value }, '调整灯带开口');
    syncDeviceInspector();
  });
  poseField = $('device-pose-field');
  poseYaw = $('device-pose-yaw');
  posePitch = $('device-pose-pitch');
  poseRoll = $('device-pose-roll');
  poseHint = $('device-pose-hint');
  poseYaw.addEventListener('change', () => commitPose('rotY', poseYaw, '调整设备朝向'));
  posePitch.addEventListener('change', () => commitPose('rotX', posePitch, '调整灯带前后倾'));
  poseRoll.addEventListener('change', () => commitPose('rotZ', poseRoll, '调整灯带左右倾'));
  for (const button of poseField.querySelectorAll('[data-pose]')) {
    button.addEventListener('click', () => applyPosePreset(button.dataset.pose));
  }
  rotationField = document.createElement('div');
  rotationField.className = 'field';
  rotationField.innerHTML = '<label for="device-rotation">朝向（度）</label><input type="number" id="device-rotation" step="any">';
  advanced.querySelector('summary').after(rotationField);
  model = $('device-model');
  const hasMesh = device => !!device?.modelId && !!deviceModel(device.modelId)?.mesh;
  labels = createLabelFields('device-label', { getValue: () => current()?.label, enabled,
    change: label => transactDeviceOrganization('修改设备标签', () => { current().label = label; }),
    model: {
      editable: () => hasMesh(current()),
      isHidden: () => !!current()?.modelHidden,
      setHidden: hidden => {
        const device = current();
        if (!enabled() || !hasMesh(device) || !!device.modelHidden === hidden) return;
        transactDeviceOrganization(hidden ? '隐藏设备模型' : '显示设备模型', () => {
          if (hidden) device.modelHidden = true; else delete device.modelHidden;
        });
        syncDeviceInspector();
      },
    } });
  fields.after(labels.element); labels.element.classList.add('device-config-only');
  labels.element.after(initSensorIconPanel());
  model.addEventListener('change', () => {
    if (!enabled()) return;
    const device = current(), height = state.floorHeight ?? WALL_H;
    const next = { ...device, modelId: model.value || null };
    const previousShape = deviceModel(device.modelId)?.lightShape ?? (device.type === 'light' ? 'point' : null);
    const nextShape = deviceModel(next.modelId)?.lightShape ?? (device.type === 'light' ? 'point' : null);
    const shapeNote = device.type === 'light' && previousShape !== nextShape
      ? `光源形态：${SHAPE_NAMES[previousShape] || '无'} → ${SHAPE_NAMES[nextShape] || '无'}` : '';
    if (device.entityId?.startsWith('water_heater.') && !isWaterHeater(next)) {
      model.value = deviceModel(device.modelId)?.id || '';
      commitEditorField(model);
      toast('当前绑定了热水器实体，请先解除绑定再切换到其他类型或无模型', 'warn');
      return;
    }
    // Switch default mounts (floor, wall, ceiling) without overriding a custom height.
    const useMount = ['appliances', 'lighting'].includes(deviceModel(next.modelId)?.category)
      && Math.abs(device.y - templateHeight(device, height)) < 1e-9;
    const y = useMount ? templateHeight(next, height) : device.y;
    const range = deviceInstallationRange(next, height);
    if (y < range.min || y > range.max) {
      showFieldError(model, '该模型超出本层高度范围，请先调整安装高度或缩放'); return;
    }
    transactDeviceOrganization('更换设备模型', () => {
      const previousSpec = metricSpecFor(device);
      device.modelId = next.modelId;
      device.y = y;
      // Role bindings belong to one meter family; drop stale roles instead of
      // carrying an electricity map onto a gas meter.
      const nextSpec = metricSpecFor(device);
      if (previousSpec !== nextSpec) {
        delete device.metricView;
        if (nextSpec) device.metricBindings = metricBindingsOf(device);
        else delete device.metricBindings;
        // A different family must not inherit hidden control targets.
        // Auxiliary fan models still share their ordinary fan binding.
        if ((previousSpec && !previousSpec.auxiliary) || (nextSpec && !nextSpec.auxiliary)) {
          device.entityId = nextSpec ? primaryEntityId(device) : null;
          Object.assign(device, { on: false, stateText: '', unit: '', haUnavailable: false });
          delete device.deviceClass;
        }
      }
    });
    commitEditorField(model);
    onModelChange(device);
    if (shapeNote) toast(shapeNote, 'info');
  });
  $('device-rotation').addEventListener('change', event => {
    if (!enabled()) return;
    const input = event.target, value = input.value.trim() ? Number(input.value) : NaN;
    if (!Number.isFinite(value)) { showFieldError(input, '请输入有效角度'); return; }
    const device = current();
    const next = inputAngleRad(device.rotY ?? 0, value);
    if (next !== (device.rotY ?? 0)) transactDeviceOrganization('旋转设备', () => { device.rotY = next; });
    input.value = String(displayAngleDeg(next));
    commitEditorField(input); syncDeviceInspector();
  });
  document.addEventListener('device-model-transform', event => {
    const device = current();
    if (device?.id !== event.detail.id) return;
    syncRotationField(device);
    syncPoseFields(device);
  });
  for (const name of ['deviceviewschange', 'canvas-layers-change']) document.addEventListener(name, () => syncDeviceInspector());
}
function syncRotationField(device, reset = false) {
  syncEditorField($('device-rotation'), displayAngleDeg(device.rotY ?? 0), `${state.activeFloorId}:${device.id}`, reset);
}
// Explicit dev.light.beam overrides the preset; null means omnidirectional.
// Only the cone width and the loop sweep are stored: the axis follows the
// fixture's face normal, with sweep tilting loop samples toward/away from the
// loop axis.
function effectiveBeam(device) {
  const override = device.light && 'beam' in device.light ? device.light.beam : undefined;
  const preset = deviceModel(device.modelId)?.light?.beam ?? null;
  return { override, effective: override !== undefined ? override : preset, preset };
}
function setBeamOverride(beam) {
  const device = current();
  if (!enabled() || device?.type !== 'light') return;
  const light = { ...(device.light || {}) };
  if (beam === undefined) delete light.beam; else light.beam = beam;
  const title = beam === undefined ? '恢复默认光束' : beam === null ? '关闭光束' : '调整光束';
  transactDeviceOrganization(title, () => {
    if (Object.keys(light).length) device.light = light; else delete device.light;
  });
  // The override may clear or re-fill an empty box; drop the draft flag so
  // syncEditorField rebuilds the value instead of keeping stale text.
  commitEditorField(beamAngle);
  commitEditorField(beamSweep);
  syncDeviceInspector();
}
function commitBeam() {
  const device = current();
  if (!enabled() || device?.type !== 'light') return;
  const angleText = beamAngle.value.trim();
  if (!angleText) { commitEditorField(beamAngle); syncDeviceInspector(); return; }
  const angle = Number(angleText);
  if (!Number.isFinite(angle) || angle <= 0 || angle > 180) { showFieldError(beamAngle, '光束角必须为 1～180 度'); return; }
  const next = { angle };
  const sweep = effectiveBeam(device).effective?.sweep;
  if (Number.isFinite(sweep) && sweep !== 0) next.sweep = sweep;
  setBeamOverride(next);
  commitEditorField(beamAngle);
}
function commitBeamSweep() {
  const device = current();
  if (!enabled() || device?.type !== 'light') return;
  const beam = effectiveBeam(device).effective;
  if (!beam || !Number.isFinite(beam.angle)) return;
  const text = beamSweep.value.trim();
  let sweep = 0;
  if (text) {
    sweep = Number(text);
    if (!Number.isFinite(sweep) || sweep < -85 || sweep > 85) { showFieldError(beamSweep, '光束收放必须为 -85～85 度'); return; }
  }
  const next = { angle: beam.angle };
  if (sweep !== 0) next.sweep = sweep;
  setBeamOverride(next);
  commitEditorField(beamSweep);
}
function resetBeam() {
  const device = current();
  if (!enabled() || device?.type !== 'light' || !device.light || !('beam' in device.light)) return;
  setBeamOverride(undefined);
}
// Strips and down/spot lights take a full 3D pose (stand on a wall, aim at a
// target). Pose fields hold radians like rotY; the panel shows degrees.
function isPose3dModel(model) {
  return model?.light?.form === 'strip' || model?.light?.form === 'downlight';
}
function commitPose(key, input, title) {
  const device = current();
  if (!enabled() || !device) return;
  const text = input.value.trim();
  if (!text) { commitEditorField(input); syncDeviceInspector(); return; }
  const degrees = Number(text);
  if (!Number.isFinite(degrees)) { showFieldError(input, '请输入有效角度'); return; }
  const next = inputAngleRad(device[key] ?? 0, degrees);
  if (next !== (device[key] ?? 0)) transactDeviceOrganization(title, () => {
    if (next === 0 && key !== 'rotY') delete device[key]; else device[key] = next;
  });
  input.value = String(displayAngleDeg(next));
  commitEditorField(input);
  syncDeviceInspector();
}
function applyPosePreset(kind) {
  const device = current();
  if (!enabled() || device?.type !== 'light' || !isPose3dModel(deviceModel(device.modelId))) return;
  transactDeviceOrganization('调整灯具姿态', () => {
    if (kind === 'level') { delete device.rotX; delete device.rotZ; }
    else if (kind === 'vertical') { delete device.rotX; device.rotZ = Math.PI / 2; }
    else if (kind === 'face') { delete device.rotZ; device.rotX = Math.PI / 2; }
  });
  syncDeviceInspector();
}
function poseStateLabel(device) {
  const x = device.rotX || 0, z = device.rotZ || 0;
  const quarter = value => Math.abs(Math.abs(value) - Math.PI / 2) < 1e-6 || Math.abs(Math.abs(value) - Math.PI * 1.5) < 1e-6;
  if (quarter(z) && Math.abs(x) < 1e-6) return '竖装（左右倾 90°）';
  if (quarter(x) && Math.abs(z) < 1e-6) return '面贴墙（前后倾 90°）';
  if (Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6) return '水平';
  return '自由倾斜';
}
function syncPoseFields(device, reset = false) {
  if (!poseField || poseField.hidden) return;
  const owner = `${state.activeFloorId}:${device.id}`;
  syncEditorField(poseYaw, displayAngleDeg(device.rotY ?? 0), owner, reset);
  syncEditorField(posePitch, displayAngleDeg(device.rotX ?? 0), owner, reset);
  syncEditorField(poseRoll, displayAngleDeg(device.rotZ ?? 0), owner, reset);
}
// Store sparse light overrides, dropping keys reset to undefined.
function updateLightOverrides(patch, title) {
  const device = current();
  if (!enabled() || device?.type !== 'light') return;
  const light = { ...(device.light || {}) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete light[key]; else light[key] = value;
  }
  transactDeviceOrganization(title, () => {
    if (Object.keys(light).length) device.light = light; else delete device.light;
  });
}
function commitLoopRadius(raw) {
  const device = current();
  if (!enabled() || device?.type !== 'light') return;
  const profile = lightProfile(device);
  if (!profile || profile.shape !== 'rect') return;
  const text = String(raw ?? '').trim();
  if (!text) { syncDeviceInspector(); return; }
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) { showFieldError(loopRadius, '圆角半径必须为 0 或正数'); return; }
  const limit = Math.min(profile.size.w, profile.size.d) / 2;
  const radius = Math.min(value, limit);
  updateLightOverrides({ radius: radius > 0 ? Number(radius.toFixed(3)) : undefined }, '调整灯带圆角');
  syncDeviceInspector();
}
export function syncDeviceInspector(reset = false) {
  const device = current(); if (!fields || !device) return;
  const owner = `${state.activeFloorId}:${device.id}`;
  // The appliance catalog includes both switches and fans, with different models.
  if (model.dataset.type !== device.type) {
    const options = deviceModelSelectGroups(device).flatMap(({ label, models }) => {
      const list = models.map(item => new Option(item.name, item.id));
      if (!label) return list;
      const group = document.createElement('optgroup'); group.label = label;
      group.append(...list); return [group];
    });
    model.replaceChildren(...options, new Option('无模型', ''));
    model.dataset.type = device.type;
  }
  const presetModel = deviceModel(device.modelId);
  const sourceShape = presetModel?.lightShape ?? (device.type === 'light' ? 'point' : null);
  const shapeName = sourceShape === 'ring' && presetModel?.light?.form === 'downlight'
    ? '圆盘光' : (SHAPE_NAMES[sourceShape] || '点光源');
  const sourceNote = device.type !== 'light' ? '' : `光源形态：${shapeName}`;
  $('device-model-source').textContent = sourceNote;
  $('device-model-source').hidden = !sourceNote;
  syncEditorField(model, presetModel?.id || '', owner, reset);
  syncRotationField(device, reset);
  const isLight = device.type === 'light';
  const profile = isLight ? lightProfile(device) : null;
  beamField.hidden = !isLight;
  if (isLight) {
    const { override, effective, preset } = effectiveBeam(device);
    syncEditorField(beamAngle, effective ? effective.angle : '', owner, reset);
    beamAngle.placeholder = effective ? '' : '全向';
    beamReset.hidden = override === undefined;
    beamOff.hidden = effective === null;
    const narrowLine = !!profile && profile.shape !== 'point' && effective && effective.angle < 30;
    const isLoopShape = profile?.shape === 'rect' || profile?.shape === 'ring';
    beamHint.textContent = (override === null ? '自定义：全向发光'
      : override ? '自定义光束（沿发光面法线出光，光束角为全锥角）'
        : preset ? '模型默认光束（可修改）' : '默认全向发光；输入光束角可沿发光面法线加方向光')
      + (isLoopShape ? '；可设光束收放：正值向轴线内收（重点照明），负值外放' : '')
      + (narrowLine ? '；线光在 30° 以下易见采样分段，建议 ≥30°' : '');
    // Loop sources (rect / ring) add a signed sweep: + tilts each sample's
    // cone axis toward the loop axis, - tilts it outward. Only meaningful once
    // a cone exists, so the row stays hidden while the source is omnidirectional.
    const showSweep = isLoopShape && !!effective;
    beamSweepField.hidden = !showSweep;
    if (showSweep) {
      const sweepDeg = Math.round((profile.beam?.sweep || 0) * 180 / Math.PI * 100) / 100;
      syncEditorField(beamSweep, sweepDeg, owner, reset);
      beamSweep.placeholder = '0';
    }
  }
  const isLoop = isLight && presetModel?.id === 'loop-light-strip-white';
  loopField.hidden = !isLoop;
  if (isLoop && profile?.rounding) {
    const { w, d } = profile.size;
    const limit = Math.min(w, d) / 2;
    const { radius, open } = profile.rounding;
    syncEditorField(loopRadius, radius, owner, reset);
    loopRadius.max = String(Number(limit.toFixed(3)));
    loopRadiusRange.max = String(Number(limit.toFixed(3)));
    loopRadiusRange.value = String(radius);
    loopOpen.value = open;
    loopHint.textContent = `外框 ${Number(w.toFixed(2))} × ${Number(d.toFixed(2))} m · 圆角最大 ${Number(limit.toFixed(2))} m（正方形拉满为圆，长方形为跑道形）`
      + (open === 'none' ? '' : ' · 已取消一边，靠墙时让开口朝向墙面');
  }
  labels.sync(owner, reset);
  syncSensorIconPanel();
  const pose3d = isLight && isPose3dModel(presetModel);
  poseField.hidden = !pose3d;
  if (pose3d) {
    syncPoseFields(device, reset);
    poseHint.textContent = `当前：${poseStateLabel(device)} · 出光方向沿发光面法线（默认向下）；「竖贴墙」把灯体竖起，「面贴墙」把发光面朝向前方（-Z），再用朝向对准目标`;
  }
  // Strips use the unified pose block above; other devices keep the simple yaw field.
  rotationField.hidden = !device.modelId || pose3d;
  const range = deviceInstallationRange(device, state.floorHeight ?? WALL_H);
  const input = $('dev-y');
  input.min = range.min; input.max = range.max;
  // A scaled shell can start between millimetres. HTML steps are relative
  // to min, so a regular 1 mm step would reject even its default height.
  input.step = [range.min, range.max, device.y ?? 0].every(v => Math.round(v * 1000) / 1000 === v) ? '0.001' : 'any';
  $('device-restore-height').parentElement.hidden = !canRestoreHeight(device);
  for (const input of document.querySelectorAll('#control-panel .device-config-only input, #control-panel .device-config-only select, #control-panel .device-config-only button')) input.disabled = !enabled();
  $('device-type').disabled = true;
  $('btn-delete-device').disabled = !enabled();
  fields.querySelector('.device-layer-notice').hidden = enabled();
  fields.hidden = labels.element.hidden = !state.editMode;
}
