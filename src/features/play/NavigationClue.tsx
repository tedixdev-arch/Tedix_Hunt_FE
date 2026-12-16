import { useState } from 'react'
import { LiveCompass, type CompassPermission } from '../navigation/LiveCompass'
import type { CurrentCheckpoint } from '../../services/api/gameplay'
import { directionDegrees } from './compass'
import { buildApiUrl } from '../../services/api/config'
import type { ProximityStatus } from './geofence'

type OrientationWithPermission = { requestPermission?: () => Promise<'granted' | 'denied'> }
const orientationApi = () => (typeof DeviceOrientationEvent === 'undefined' ? undefined : DeviceOrientationEvent as unknown as OrientationWithPermission)

const SIGNAL: Record<ProximityStatus | 'none', { bars: number; label: string }> = {
  none: { bars: 1, label: 'SEARCHING' }, inaccurate: { bars: 1, label: 'SEARCHING' },
  far: { bars: 2, label: 'FAINT' }, near: { bars: 4, label: 'STRONG' }, arrived: { bars: 5, label: 'LOCKED' },
}

/**
 * The clue for the unlocked checkpoint, styled like the template flow's navigation card. Everything shown comes from
 * the Creator's Next Checkpoint / Navigation content (served by the API from the previous checkpoint); the visual
 * follows the Creator's navigation mode. Checkpoint 1 has no clue: its meeting point is marked on the map instead.
 * `signal` is the participant's own proximity band (from the 25 m / 10 m geofence) for the signal-strength mode.
 */
export function NavigationClue({ current, total, signal = null }: { current: CurrentCheckpoint; total: number; signal?: ProximityStatus | null }) {
  const { clue, location } = current.navigation
  const first = current.ordinal === 1
  const destination = (first ? location : clue?.nextLocation ?? location) ?? 'Next checkpoint'
  const step = current.kind === 'finish' ? 'FinishPoint' : `Checkpoint ${current.ordinal} of ${total}`
  const text = first ? 'Head to the marked meeting point on the map to begin.'
    : clue?.navigationClue ?? 'Follow the story to find your next checkpoint. Its location is not marked on the map.'
  const direction = first ? null : clue?.direction ?? null
  const distance = first ? null : clue?.distance ?? null
  // The Creator's reference photo of the destination, for landmark recognition. Same clue, same checkpoint.
  const image = first ? null : clue?.landmarkImageUrl ?? null
  const mode = first ? null : clue?.navigationMode ?? (directionDegrees(direction) !== null ? 'compass' : null)

  return <section aria-label="Your next destination"
    className="grid gap-4 rounded-2xl border border-white/10 bg-gradient-to-b from-[#0d241e] to-[#091713] p-5 text-[#f4f8f7] shadow-[0_18px_40px_rgba(0,0,0,0.35)]">
    <p className="mission-eyebrow">{step} / {first ? 'meeting point' : 'route unlocked'}</p>
    <h1 className="text-[clamp(2rem,9vw,3rem)] font-semibold leading-[0.98] tracking-[-0.045em]">{destination}</h1>
    {(direction || distance) && <div className="compass-readout" aria-label={[direction && `Direction ${direction}`, distance && `Distance ${distance}`].filter(Boolean).join(', ')}>
      <span>{direction}</span><strong>{distance}</strong>
    </div>}
    <p className="text-base leading-relaxed text-[#d7e2df]">{text}</p>
    {mode === 'compass' && direction && <CompassVisual direction={direction} />}
    {image && <figure className="grid gap-2" aria-label="Landmark reference image">
      <img src={buildApiUrl(image)} alt={`Landmark to find: ${destination}`} className="max-h-72 w-full rounded-xl border border-[#4c7067] bg-[#0b1c17] object-contain" />
      <figcaption className="text-xs text-[#a9bbb6]">Find this landmark. Compare it with what you see around you.</figcaption>
    </figure>}
    {mode === 'landmark' && !image && <div className="grid justify-items-center gap-2 rounded-xl border border-[#4c7067] p-4 text-center" aria-label="Landmark route">
      <span aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-full border-4 border-[#c9d6d2] bg-[#0b1c17] text-2xl">🏛️</span>
      <p className="text-xs text-[#a9bbb6]">Match the landmark described in the clue.</p>
    </div>}
    {mode === 'decoded-route' && <div className="decoded-route" aria-label="Decoded route">
      <span>{direction ?? '—'}</span><b>decoded route</b><strong>{distance ?? ''}</strong>
    </div>}
    {mode === 'signal-strength' && <div className="signal-strength mb-5" aria-label={`Signal strength ${SIGNAL[signal ?? 'none'].label.toLowerCase()}`}>
      {[1, 2, 3, 4, 5].map(n => <span key={n} className={n <= SIGNAL[signal ?? 'none'].bars ? 'active' : ''} />)}
      <strong>{SIGNAL[signal ?? 'none'].label}</strong>
    </div>}
  </section>
}

/** Live compass, with the one-tap motion permission iOS Safari requires before it reports a heading. */
function CompassVisual({ direction }: { direction: string }) {
  const [permission, setPermission] = useState<CompassPermission>('unknown')
  const needsTap = typeof orientationApi()?.requestPermission === 'function' && permission === 'unknown'
  const enable = async () => {
    try { setPermission(await orientationApi()!.requestPermission!()) } catch { setPermission('denied') }
  }
  return <div className="grid justify-items-center gap-2">
    <LiveCompass direction={direction} permission={permission} mapsHint={false} />
    {needsTap && <button type="button" onClick={enable}
      className="min-h-11 rounded-xl border border-[#61e4c3]/40 px-4 text-sm font-bold text-[#61e4c3]">Turn on live compass</button>}
  </div>
}
