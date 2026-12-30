import { state, nextId } from '../../core/state/state.js';
import { assignDeviceArea } from '../../domain/areas/areas.js';
import { toast } from '../../ui/utils.js';
import { isFloorSceneReady } from '../../features/floors/floors.js';
import { defaultDeviceLayerFor } from '../../domain/devices/device-organization.js';
import { normalizeDevicePresentation, deviceModel } from '../../domain/devices/device-presentation.js';
import { canEditKind } from '../canvas-layers.js';
import { nextDeviceName } from '../../core/state/device-state.js';
import { ha } from '../../integrations/home-assistant/session.js';
import { applyHaStateToDevice } from '../../integrations/home-assistant/ha-client.js';
import { refreshDeviceCatalog } from '../../devices/device-catalog.js';
import { deviceStore } from '../../core/state/device-records.js';

function createDeviceFromTemplate(template, hit) {
  if (!isFloorSceneReady() || !canEditKind('device')) return null;
  if (!template) {
    toast("请先从设备列表选择一个设备", "warn");
    return null;
  }
  if (template.entityId && state.devices.some((item) => item.entityId === template.entityId)) {
    toast("该 Home Assistant 实体已放置", "warn");
    refreshDeviceCatalog();
    return null;
  }
  const type = template.type || "switch";
  const model = deviceModel(template.modelId);
  const dev = normalizeDevicePresentation({
    id: nextId("dev"),
    type,
    name: model?.name || nextDeviceName(type),
    nameLocked: true,
    modelId: model?.id ?? null,
    scale: template.scale,
    room: "", roomAuto: true,
    x: hit.x,
    z: hit.z,
    y: Number.isFinite(hit.y) ? hit.y : 1.2,
    on: false,
    brightness: 0,
    kelvin: 4000,
    entityId: null,
    layerId: defaultDeviceLayerFor({ type, modelId: model?.id ?? null }),
    collectionId: null,
    stateText: "",
    unit: template.attributes?.unit || "",
    deviceClass: template.attributes?.deviceClass || "",
  });
  const haState = dev.entityId ? ha.getState(dev.entityId) : null;
  if (haState) applyHaStateToDevice(dev, haState);
  else if (template.source === "ha") {
    applyHaStateToDevice(dev, {
      entity_id: dev.entityId,
      state: template.state,
      attributes: {
        friendly_name: template.name,
        device_class: template.attributes?.deviceClass,
        unit_of_measurement: template.attributes?.unit,
        brightness: template.attributes?.brightness,
        color_temp_kelvin: template.attributes?.colorTempKelvin,
        current_position: template.attributes?.currentPosition,
        percentage: template.attributes?.percentage,
      },
    });
  }
  assignDeviceArea(dev, state.zones);
  deviceStore.add(dev);
  return dev;
}

export { createDeviceFromTemplate };
