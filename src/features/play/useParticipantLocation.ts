import { useEffect, useState } from 'react'
import { LOW_ACCURACY_METERS, SIGNAL_LOST_AFTER_MS, type Fix } from './geofence'

/**
 * locating    – waiting for the first reading (the permission prompt may be open)
 * ok          – a fresh reading is available
 * inaccurate  – fresh, but less precise than LOW_ACCURACY_METERS
 * denied      – the participant refused location access
 * unavailable – location services/GPS are off or the position cannot be determined
 * lost        – we had readings, but none recently (signal dropped)
 * unsupported – the browser has no geolocation
 */
export type LocationStatus = 'locating' | 'ok' | 'inaccurate' | 'denied' | 'unavailable' | 'lost' | 'unsupported'
export interface ParticipantLocation { status: LocationStatus; fix: Fix | null }

const supported = () => typeof navigator !== 'undefined' && 'geolocation' in navigator

/** Watches the device position while `enabled`; the watch and timers are always cleared on disable/unmount. */
export function useParticipantLocation(enabled: boolean): ParticipantLocation {
  const [location, setLocation] = useState<ParticipantLocation>(() => ({ status: supported() ? 'locating' : 'unsupported', fix: null }))
  useEffect(() => {
    if (!enabled) return
    if (!supported()) { setLocation({ status: 'unsupported', fix: null }); return }
    let active = true, probing = false, lastFixAt = 0, hadFix = false
    const accept = (position: GeolocationPosition) => {
      if (!active) return
      const fix: Fix = { latitude: position.coords.latitude, longitude: position.coords.longitude,
        accuracyMeters: position.coords.accuracy, observedAt: position.timestamp || Date.now() }
      lastFixAt = Date.now(); hadFix = true
      setLocation({ status: fix.accuracyMeters > LOW_ACCURACY_METERS ? 'inaccurate' : 'ok', fix })
    }
    const reject = (error: GeolocationPositionError) => {
      if (!active) return
      // Permission denial is final until the participant changes it; other errors keep the last reading for display only.
      if (error.code === error.PERMISSION_DENIED) setLocation({ status: 'denied', fix: null })
      else setLocation(previous => ({ status: hadFix ? 'lost' : error.code === error.TIMEOUT ? 'locating' : 'unavailable', fix: previous.fix }))
    }
    setLocation({ status: 'locating', fix: null })
    // Starting the watch is what asks for permission, so it happens as navigation begins.
    const watchId = navigator.geolocation.watchPosition(accept, reject, { enableHighAccuracy: true, maximumAge: 5000 })
    // Browsers may stay silent for a phone that isn't moving: re-poll before declaring the signal lost.
    const timer = window.setInterval(() => {
      if (!hadFix || probing || Date.now() - lastFixAt < SIGNAL_LOST_AFTER_MS) return
      probing = true
      navigator.geolocation.getCurrentPosition(
        position => { probing = false; accept(position) },
        error => { probing = false; reject(error) },
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 })
    }, 5000)
    return () => { active = false; navigator.geolocation.clearWatch(watchId); window.clearInterval(timer) }
  }, [enabled])
  return location
}
