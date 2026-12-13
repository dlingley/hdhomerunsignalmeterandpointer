export const wrap = angle => ((angle % 360) + 360) % 360;
export const turn = (from, to) => wrap(to - from + 180) - 180;
export const degrees = angle => Math.round(wrap(angle)) % 360;

export function sensorAngle(event) {
  if (Number.isFinite(event.webkitCompassHeading)) return wrap(event.webkitCompassHeading);
  if (!event.absolute || !Number.isFinite(event.alpha)) return null;
  return wrap(-event.alpha);
}

export function snapshot(raw, source, declination, target, frequency) {
  if (!Number.isFinite(raw)) return null;
  const magnetic = source !== 'manual-true';
  const trueHeading = magnetic && !Number.isFinite(declination) ? null :
    degrees(raw + (magnetic ? declination : 0));
  return { raw: degrees(raw), source, trueHeading, target: Number.isFinite(target) ? degrees(target) : null,
    frequency: frequency || null };
}
