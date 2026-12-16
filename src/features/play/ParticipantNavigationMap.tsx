import { useMemo, useState } from 'react'
import { TedixMap, type TedixMapCheckpoint } from '../../components/TedixMap'
import type { CompletedMapCheckpoint, Fix } from './geofence'

/**
 * Navigation map for participants. It receives only checkpoints already completed, the device's own position and,
 * while travelling to checkpoint 1 only, that first meeting point. An unlocked later checkpoint is never a prop,
 * so it cannot be drawn or used to centre the map.
 */
export function ParticipantNavigationMap({ completed, fix, firstCheckpoint }: {
  completed: CompletedMapCheckpoint[]; fix: Fix | null; firstCheckpoint?: CompletedMapCheckpoint | null
}) {
  const markers = useMemo<TedixMapCheckpoint[]>(() => [
    ...completed.map(c => ({ checkpointNumber: c.ordinal, name: `${c.name} (completed)`, latitude: c.latitude, longitude: c.longitude, radiusMeters: 0, verified: true })),
    ...firstCheckpoint ? [{ checkpointNumber: 1, name: `${firstCheckpoint.name} (start here)`, latitude: firstCheckpoint.latitude, longitude: firstCheckpoint.longitude, radiusMeters: 0 }] : [],
  ], [completed, firstCheckpoint])
  const [recentre, setRecentre] = useState<{ latitude: number; longitude: number } | undefined>()
  // Start where the participant last was, at the first meeting point, or where they are now.
  const start = completed[completed.length - 1] ?? firstCheckpoint ?? fix
  const userPosition = useMemo(() => fix ? { latitude: fix.latitude, longitude: fix.longitude, accuracyMeters: fix.accuracyMeters } : undefined,
    [fix?.latitude, fix?.longitude, fix?.accuracyMeters])
  return <section aria-label="Navigation map" className="overflow-hidden rounded-2xl border border-white/10 bg-white/5">
    {start ? <div className="relative h-[320px] sm:h-96">
      <TedixMap initialLatitude={start.latitude} initialLongitude={start.longitude} initialZoom={16}
        checkpoints={markers} checkpointRadii={false} userPosition={userPosition} cameraTarget={recentre} />
      {fix && <button type="button" className="absolute bottom-8 right-2 z-10 min-h-11 rounded-xl bg-slate-950/85 px-3 text-sm font-bold text-white shadow"
        onClick={() => setRecentre({ latitude: fix.latitude, longitude: fix.longitude })}>Centre on me</button>}
    </div> : <p role="status" className="grid h-40 place-items-center px-4 text-center text-sm text-slate-300">The map appears once your location is found.</p>}
    <p className="px-4 py-2 text-xs text-slate-400">
      {firstCheckpoint ? 'Shows your first checkpoint and your position.'
        : `${completed.length ? `Shows the ${completed.length === 1 ? 'checkpoint' : `${completed.length} checkpoints`} you have completed and your position.` : 'Shows your position.'} The next checkpoint is not marked. Follow the clue. Story directions are part of the puzzle: use real walking routes and stay safe.`}
    </p>
  </section>
}
