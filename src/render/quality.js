// Puts one of the steps in QUALITY.STEPS (config.js) into effect. `keepPace` in main.js
// decides which.
import { QUALITY } from '../config.js';
import { setDetail } from './detail.js';
import { setSmoke } from './particles.js';

export function applyQuality(step, { rig, composer, phone = false }) {
  const { lose, smooth, smoke, reflect, relief } = QUALITY.STEPS[step];
  rig.setReflect(reflect, relief);
  setDetail(lose);
  setSmoke(smoke);
  const samples = Math.min(smooth, phone ? 2 : 4);
  for (const t of [composer.renderTarget1, composer.renderTarget2]) {
    if (t.samples === samples) continue;
    t.samples = samples;
    t.dispose(); // made again, as it now is, when next drawn into
  }
}
