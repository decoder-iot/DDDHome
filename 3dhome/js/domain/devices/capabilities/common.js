export const choices = values => Array.isArray(values) ? [...new Set(values.filter(v => typeof v === 'string' && v.trim()))] : [];
export const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
export const numberOr = (value, fallback) => Number.isFinite(value) ? value : fallback;

export function featureMask(attrs) {
  const bits = Number(attrs?.supported_features);
  return Number.isSafeInteger(bits) && bits > 0 ? bits : 0;
}

export function service(domain) {
  return (service, data = {}) => ({ domain, service, data });
}
