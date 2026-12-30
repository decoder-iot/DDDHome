import { lightCapabilities } from '../light-color.js';
import { isRelayLight } from '../device-presentation.js';

export function lampCapabilities(caps, { dev, local, attrs }) {
  // Feature bits have different meanings in the switch and light domains.
  const modes = local ? ['color_temp'] : isRelayLight(dev) ? ['onoff'] : null;
  Object.assign(caps, lightCapabilities(modes ? { supported_color_modes: modes } : attrs));
}
