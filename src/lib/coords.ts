/** Zeměpisné souřadnice jako text se světovými stranami: 38.72° N 9.14° W. */
export function formatCoord(value: number, pos: string, neg: string, digits = 4): string {
  return `${Math.abs(value).toFixed(digits)}° ${value >= 0 ? pos : neg}`;
}

export function formatLatLon(lat: number, lon: number, digits = 4): string {
  return `${formatCoord(lat, 'N', 'S', digits)} ${formatCoord(lon, 'E', 'W', digits)}`;
}
