// Two independent equal-size proportions, two-sided alpha .05, 80% power.
import { pathToFileURL } from 'node:url';
export function perArm(rate, lift = 0.05) {
  if (!Number.isFinite(rate) || rate <= 0 || rate + lift >= 1 || lift <= 0) throw new Error('Expected a baseline rate between 0 and 0.95 for a five-point lift.');
  const target = rate + lift;
  const pooled = (rate + target) / 2;
  return Math.ceil(((1.959964 * Math.sqrt(2 * pooled * (1 - pooled)) + 0.841621 * Math.sqrt(rate * (1 - rate) + target * (1 - target))) / lift) ** 2);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(perArm(Number(process.argv[2])) + ' eligible browsers per arm');
}
