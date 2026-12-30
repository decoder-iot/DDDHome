import { state } from '../../core/state/state.js';
import { $, inputAngleRad, displayAngleDeg, toast } from '../../ui/utils.js';
import { compatibleDeviceModels, deviceInstallationRange, deviceModel, deviceScaleYLimit, isWaterHeater, templateHeight } from '../../domain/devices/device-presentation.js';
import { transactDeviceOrganization } from '../../core/history/device-organization-history.js';
import { createLabelFields } from './device-label-fields.js';
import { syncEditorField, commitEditorField, showFieldError } from '../editor-drafts.js';
import { canEditKind } from '../canvas-layers.js';
import { WALL_H } from '../../core/constants.js';
import { metricBindingsOf, metricSpecFor, primaryEntityId } from '../../domain/devices/metric-device.js';
import { initSensorIconPanel, syncSensorIconPanel } from './sensor-icon-panel.js';

const current = () => state.devices.find(device => device.id === state.selectedDeviceId);
const enabled = () => canEditKind('device') && !!current();
// .1 is the minimum normal handle scale. Never rewrite old or custom layouts on load.
const canRestoreHeight = device => deviceModel(device.modelId) && device.scale?.y < .1 &&
  deviceScaleYLimit(device.modelId, device.y, state.floorHeight ?? WALL_H) >= 1;
let labels, fields, model, rotationField;
export function initDeviceInspector(advanced, onModelChange) {
  fields = document.createElement('div'); fields.className = 'device-presentation-fields device-config-only';
  fields.innerHTML = `<div class="device-layer-notice" hidden>无法编辑此设备，请在顶部「图层」检查显示、锁定和冻结状态。</div>
    <div class="field"><label for="device-model">模型</label><select id="device-model"></select></div>
    <div class="field"><label for="dev-y">安装高度（米）</label><input id="dev-y" type="number" step="0.001">
      <div hidden><button type="button" class="btn" id="device-restore-height" title="只恢复模型的默认高度，保留安装位置、宽度和深度">恢复模型高度</button></div>
    </div>`;
  $('device-availability').after(fields);
  $('device-restore-height').addEventListener('click', () => {
    const device = current();
    if (!enabled() || !canRestoreHeight(device)) return;
    transactDeviceOrganization('恢复模型高度', () => { device.scale = { ...device.scale, y: 1 }; });
  });
  rotationField = document.createElement('div');
  rotationField.className = 'field';
  rotationField.innerHTML = '<label for="device-rotation">旋转（度）</label><input type="number" id="device-rotation" step="any">';
  advanced.querySelector('summary').after(rotationField);
  model = $('device-model');
  labels = createLabelFields('device-label', { getValue: () => current()?.label, enabled,
    change: label => transactDeviceOrganization('修改设备标签', () => { current().label = label; }) });
  fields.after(labels.element); labels.element.classList.add('device-config-only');
  labels.element.after(initSensorIconPanel());
  model.addEventListener('change', () => {
    if (!enabled()) return;
    const device = current(), height = state.floorHeight ?? WALL_H;
    const next = { ...device, modelId: model.value || null };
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
    if (device?.id === event.detail.id) syncRotationField(device);
  });
  for (const name of ['deviceviewschange', 'canvas-layers-change']) document.addEventListener(name, () => syncDeviceInspector());
}
function syncRotationField(device, reset = false) {
  syncEditorField($('device-rotation'), displayAngleDeg(device.rotY ?? 0), `${state.activeFloorId}:${device.id}`, reset);
}
export function syncDeviceInspector(reset = false) {
  const device = current(); if (!fields || !device) return;
  const owner = `${state.activeFloorId}:${device.id}`;
  // The appliance catalog includes both switches and fans, with different models.
  if (model.dataset.type !== device.type) {
    model.replaceChildren(...compatibleDeviceModels(device).map(item => new Option(item.name, item.id)), new Option('无模型', ''));
    model.dataset.type = device.type;
  }
  syncEditorField(model, deviceModel(device.modelId)?.id || '', owner, reset);
  syncRotationField(device, reset);
  labels.sync(owner, reset);
  syncSensorIconPanel();
  rotationField.hidden = !device.modelId;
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
