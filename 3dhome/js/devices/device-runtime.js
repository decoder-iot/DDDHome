import { state } from '../core/state/state.js';
import { entities } from '../renderer/scene/scene.js';
import { furnitureDeviceType } from '../domain/furniture/defaults.js';
import { kitchenBindingsOf, kitchenDisplayKey, kitchenSpec } from '../domain/bindings/kitchen-bindings.js';
import { laundryBindingsOf, laundryDisplayKey, laundrySpec } from '../domain/bindings/laundry-bindings.js';
import { defaultDeviceLayer } from '../domain/devices/device-organization.js';
import { labelSettings } from '../domain/devices/device-presentation.js';
import { deviceArea } from '../domain/areas/areas.js';

function roomFields(item, zones) {
  const area = deviceArea(item, zones);
  return { areaId: area?.id ?? null, room: area?.name || '' };
}

/** Adapt smart furniture without making a second saved device record. */
export function furnitureDeviceRecord(object) {
  const data = object?.userData || object;
  const type = furnitureDeviceType(data?.type);
  if (!type) return null;
  const position = object.position || object;
  const kitchen = kitchenSpec(type);
  const laundry = laundrySpec(type);
  const roleIds = kitchen ? Object.values(kitchenBindingsOf(data))
    : laundry ? Object.values(laundryBindingsOf(data)) : null;
  return { kind: 'furniture', id: `model:${data.id}`, sourceId: data.id, name: data.name, type,
    ...(roleIds && { roleEntityIds: roleIds, applianceName: (kitchen || laundry).name,
      displayKey: kitchen ? kitchenDisplayKey(data) : laundryDisplayKey(data) }),
    ...(laundry ? { metricBindings: laundryBindingsOf(data),
      ...(typeof data.batchControl === 'boolean' ? { batchControl: data.batchControl } : {}) } : {}),
    ...roomFields(position, object.userData ? state.zones : []),
    x: position.x, y: position.y || 0, z: position.z, entityId: data.entityId || null,
    label: labelSettings(data.label), modelHidden: !!data.modelHidden, layerId: defaultDeviceLayer(type), object };
}
export function currentDeviceRecords() {
  return [...state.devices.map(device => ({ ...device, ...roomFields(device, state.zones), kind: 'device', sourceId: device.id })),
    ...[...entities.values()].filter(object => object.userData.kind === 'furniture').map(furnitureDeviceRecord).filter(Boolean)];
}

// A lift has temporary Three.js IDs. Keep the saved IDs and areas for the
// incoming cards, but use its actual models to read smart-furniture state.
export function slidingDeviceRecords(floor, lift) {
  const records = floor.devices.map(device => ({ ...device, ...roomFields(device, floor.zones),
    kind: 'device', sourceId: device.id }));
  for (const object of lift.children) {
    if (object.userData.kind !== 'furniture') continue;
    const record = furnitureDeviceRecord(object);
    if (!record) continue;
    const sourceId = object.userData.sourceId;
    records.push({ ...record, id: `model:${sourceId}`, sourceId, ...roomFields(object.position, floor.zones) });
  }
  return records;
}
