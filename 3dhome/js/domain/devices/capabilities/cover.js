import { choices, within, service } from './common.js';

const COVER = { open: 1, close: 2, position: 4, stop: 8, tiltOpen: 16, tiltClose: 32, tiltStop: 64, tiltPosition: 128 };
const COVER_SPEED = 256;
const call = service('cover');

export function coverCapabilities(caps, { features, local, attrs }) {
  for (const [key, flag] of Object.entries(COVER)) caps[key] = local ? flag <= COVER.stop : !!(features & flag);
  caps.coverSpeeds = features & COVER_SPEED && (caps.open || caps.close || caps.position) ? choices(attrs.supported_speeds) : [];
}

export function coverCommand({ caps, key, value }) {
  if (['open', 'close', 'position'].includes(key) && caps[key]) {
    const data = {};
    if (value?.speed !== undefined) {
      if (!caps.coverSpeeds.includes(value.speed)) return null;
      data.speed = value.speed;
    }
    if (key !== 'position') return call(key + '_cover', data);
    const position = value?.position ?? value;
    return within(position, 0, 100) ? call('set_cover_position', { ...data, position: Math.round(position) }) : null;
  }
  if (key === 'stop' && caps.stop) return call('stop_cover');
  if (['tiltOpen', 'tiltClose', 'tiltStop'].includes(key) && caps[key]) return call(key.slice(4).toLowerCase() + '_cover_tilt');
  if (key === 'tiltPosition' && caps.tiltPosition && within(value, 0, 100)) return call('set_cover_tilt_position', { tilt_position: Math.round(value) });
  return null;
}
