import { deviceCapabilities, canControlDevice, extraService } from '../../domain/devices/device-capabilities.js';

// Map a typed control to a single HA service, rechecking live capability and
// binding on dispatch. The client also enforces its edit-mode write guard.
export async function sendDeviceCommand(ha, dev, payload, command, movement) {
  if (!canControlDevice(dev, ha)) throw new Error("Home Assistant 已断开或设备离线");
  const entity = ha.getState(dev.entityId);
  const caps = deviceCapabilities(dev, entity);
  if (dev.type === 'light') {
    // HA treats color temperature as a mode change. Never send the last
    // white temperature with a brightness gesture or a power toggle.
    if (!['power', 'brightness', 'kelvin'].includes(command) || !caps[command]) throw new Error('灯光属性已变更');
    const data = { on: payload.on };
    if (command === 'brightness') data.brightness = payload.brightness;
    if (command === 'kelvin') data.kelvin = Math.min(caps.maxKelvin, Math.max(caps.minKelvin, payload.kelvin));
    await ha.setLight(dev.entityId, data);
  } else if (dev.type === 'switch' && !caps.waterHeater) {
    if (command !== 'power' || typeof payload.on !== 'boolean') throw new Error('开关只支持电源控制');
    await ha.setSwitch(dev.entityId, payload.on);
  } else {
    const value = dev.type === 'cover' ? movement : command === 'speed' ? payload.brightness
      : command === 'power' ? payload.on : payload[command];
    const call = extraService(dev, entity, command, value);
    if (!call) throw new Error('设备不再支持该操作');
    await ha.callService(call.domain, call.service, call.data, { entity_id: dev.entityId });
  }
}
