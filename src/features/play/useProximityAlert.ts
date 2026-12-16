import { useCallback, useEffect, useState } from 'react'
import { distanceMeters, PROXIMITY_RADIUS_METERS, readNotified, rememberNotified, validLatLng, type LatLng } from './geofence'
import type { ParticipantLocation } from './useParticipantLocation'

/** Leaving to beyond this distance re-arms the notification (hysteresis, so GPS jitter at the edge cannot repeat it). */
export const PROXIMITY_REARM_METERS = 35

const storage = () => { try { return window.sessionStorage } catch { return undefined } }

/**
 * "You're at the checkpoint" hint for the unlocked checkpoint, from the continuous location watch. It appears once
 * when a fresh, accurate reading enters the 25 m radius, never again while the participant stays inside (including
 * after a refresh in the same browser session), and again only after they have walked out beyond 35 m and back.
 * It never confirms arrival: the participant still checks in with "I'm here", which the server verifies.
 */
export function useProximityAlert(huntId: string, checkpointId: string, target: LatLng | null, location: ParticipantLocation) {
  const [shown, setShown] = useState<string | null>(null)
  const { status, fix } = location
  useEffect(() => {
    if (status !== 'ok' || !fix || !validLatLng(target)) return
    const distance = distanceMeters(fix, target)
    const inside = readNotified(storage(), huntId)
    if (distance <= PROXIMITY_RADIUS_METERS) {
      if (inside.has(checkpointId)) return
      rememberNotified(storage(), huntId, checkpointId)
      setShown(checkpointId)
      try { navigator.vibrate?.(200) } catch { /* optional haptics */ }
    } else if (distance > PROXIMITY_REARM_METERS && inside.has(checkpointId)) {
      rememberNotified(storage(), huntId, checkpointId, false)
    }
  }, [huntId, checkpointId, target?.latitude, target?.longitude, status, fix])
  const dismiss = useCallback(() => setShown(null), [])
  return { alert: shown === checkpointId, dismiss }
}
