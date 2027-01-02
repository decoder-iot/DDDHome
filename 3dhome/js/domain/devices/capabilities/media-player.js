import { within, service } from './common.js';

// HA media_player supported_features bits used by the shell.
const MEDIA = { volumeSet: 4, volumeMute: 8, turnOn: 128, turnOff: 256, stop: 4096, selectSource: 2048 };
const call = service('media_player');

export function mediaPlayerCapabilities(caps, { local, features, attrs }) {
  caps.mediaPlayer = true;
  caps.turnOn = local || !!(features & MEDIA.turnOn) || !!(features & (MEDIA.volumeSet | MEDIA.volumeMute));
  caps.turnOff = local || !!(features & MEDIA.turnOff) || !!(features & MEDIA.stop);
  caps.power = caps.turnOn && caps.turnOff;
  caps.brightness = local || !!(features & MEDIA.volumeSet);
  caps.mute = !!(features & MEDIA.volumeMute);
  caps.source = !!(features & MEDIA.selectSource);
  caps.sourceList = Array.isArray(attrs?.source_list) ? attrs.source_list : [];
  caps.readOnly = !caps.power && !caps.brightness && !caps.mute;
}

export function mediaPlayerCommand({ caps, entity, key, value }) {
  if (key === 'power' && typeof value === 'boolean') {
    if (!value) return call('turn_off');
    return call(['playing', 'paused'].includes(entity?.state) ? 'media_play' : 'turn_on');
  }
  if (key === 'brightness' && caps.brightness && within(value, 0, 100)) {
    const level = Math.round(value) / 100;
    if (['off', 'standby'].includes(entity?.state) && value > 0 && caps.turnOn) {
      return call('turn_on', { volume_level: level });
    }
    return call('volume_set', { volume_level: level });
  }
  if (key === 'mute' && caps.mute && typeof value === 'boolean') {
    return call('volume_mute', { is_volume_muted: value });
  }
  return null;
}
