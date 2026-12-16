import type { PlayState } from '../../services/api/gameplay.ts'

/**
 * Participant-side proximity hints. These are UI only: arrival is still verified by the server
 * (POST …/proximity) and nothing here completes a checkpoint or a challenge.
 */
export const PROXIMITY_RADIUS_METERS = 25
/** Readings the phone reports as less precise than this cannot say "you are within 25 m". */
export const LOW_ACCURACY_METERS = 30
/** Without a fresh reading for this long, the signal is treated as lost (stationary phones are re-polled first). */
export const SIGNAL_LOST_AFTER_MS = 30_000

export interface LatLng { latitude: number; longitude: number }
export interface Fix extends LatLng { accuracyMeters: number; observedAt: number }

const EARTH_RADIUS_METERS = 6_371_008.8

/** Great-circle (haversine) distance in metres between two WGS84 points. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const r = (v: number) => v * Math.PI / 180
  const h = Math.sin(r(b.latitude - a.latitude) / 2) ** 2
    + Math.cos(r(a.latitude)) * Math.cos(r(b.latitude)) * Math.sin(r(b.longitude - a.longitude) / 2) ** 2
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, h)))
}

export function validLatLng(point: Partial<LatLng> | null | undefined): point is LatLng {
  return !!point && typeof point.latitude === 'number' && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
    && typeof point.longitude === 'number' && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180
}

/** "Arrived" is stricter than "near": very close, with a precise reading. Drives the signal-strength clue visual only. */
export const ARRIVED_RADIUS_METERS = 10
export const ARRIVED_ACCURACY_METERS = 15

export type ProximityStatus = 'arrived' | 'near' | 'far' | 'inaccurate'
export interface Proximity { status: ProximityStatus; distance: number }

/**
 * Where is this reading relative to the (hidden) target? Imprecise readings never count as near, and "arrived"
 * additionally needs a precise reading so a wobbly fix cannot claim the participant is at the checkpoint.
 */
export function evaluateProximity(fix: Fix, target: LatLng, radius = PROXIMITY_RADIUS_METERS): Proximity {
  const distance = distanceMeters(fix, target)
  if (!Number.isFinite(fix.accuracyMeters) || fix.accuracyMeters > LOW_ACCURACY_METERS) return { status: 'inaccurate', distance }
  if (distance <= ARRIVED_RADIUS_METERS && fix.accuracyMeters <= ARRIVED_ACCURACY_METERS) return { status: 'arrived', distance }
  return { status: distance <= radius ? 'near' : 'far', distance }
}

export interface CompletedMapCheckpoint { checkpointId: string; ordinal: number; kind: string; name: string; latitude: number; longitude: number }

/**
 * Only checkpoints the participant has completed may appear on the map. The current (unlocked, not yet found)
 * checkpoint is excluded even if it were present, and anything without a valid server position is skipped.
 */
export function completedMapCheckpoints(state: Pick<PlayState, 'checkpoints' | 'history' | 'current'>): CompletedMapCheckpoint[] {
  const completed = new Set(state.checkpoints.filter(c => c.completed).map(c => c.checkpointId))
  const currentId = state.current?.checkpointId
  return state.history
    .filter(h => completed.has(h.checkpointId) && h.checkpointId !== currentId && validLatLng(h.position))
    .map(h => ({ checkpointId: h.checkpointId, ordinal: h.ordinal, kind: h.kind, name: h.location ?? `Checkpoint ${h.ordinal}`,
      latitude: h.position!.latitude, longitude: h.position!.longitude }))
    .sort((a, b) => a.ordinal - b.ordinal)
}

/**
 * The one exception to "completed checkpoints only": the first checkpoint is the Hunt's meeting point, so while
 * participants are travelling to it, it is shown. Any later unlocked checkpoint is found with its clue instead.
 */
export function firstCheckpointMarker(state: Pick<PlayState, 'stage' | 'current'>): CompletedMapCheckpoint | null {
  const current = state.current
  const target = current?.navigation.target
  if (state.stage !== 'navigate' || !current || current.ordinal !== 1 || !validLatLng(target)) return null
  return { checkpointId: current.checkpointId, ordinal: 1, kind: current.kind, name: current.navigation.location ?? 'Checkpoint 1',
    latitude: target.latitude, longitude: target.longitude }
}

/** Checkpoints whose 25 m notification was shown, per browser session (survives reloads; cleared on leaving the area). */
export function notifiedKey(huntId: string) { return `tedix:proximity-notified:${huntId}` }
export function readNotified(storage: Pick<Storage, 'getItem'> | undefined, huntId: string): Set<string> {
  try {
    const parsed = JSON.parse(storage?.getItem(notifiedKey(huntId)) ?? '[]')
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [])
  } catch { return new Set() }
}
/** Marks (or, with `notified` false, clears) the proximity notification for a checkpoint. */
export function rememberNotified(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined, huntId: string, checkpointId: string, notified = true) {
  const next = readNotified(storage, huntId)
  if (notified) next.add(checkpointId); else next.delete(checkpointId)
  try { storage?.setItem(notifiedKey(huntId), JSON.stringify([...next])) } catch { /* private mode: in-memory guard still applies */ }
}
