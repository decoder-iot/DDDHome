import { views as lights } from './lighting/views.js';
import { views as sensors } from './sensors/views.js';
import { views as appliances } from './appliances/views.js';
import { views as heaters } from './appliances/water-heater/views.js';
import { views as media } from './appliances/media/views.js';

// Browser artwork is indexed by compatibility group, not by legacy persisted IDs.
export const deviceViews = Object.freeze({ ...lights, ...sensors, ...appliances, ...heaters, ...media });
