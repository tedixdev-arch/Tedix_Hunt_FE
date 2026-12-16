const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
const WORDS: Record<string, string> = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' }
/** Bearing in degrees for a compass direction such as "NW" or "North", or null when it is free text. */
export function directionDegrees(direction: string | null | undefined): number | null {
  if (!direction) return null
  const key = direction.trim().toUpperCase().replace(/[\s-]+/g, '')
  const i = COMPASS.indexOf(WORDS[key] ?? key)
  return i < 0 ? null : i * 22.5
}
