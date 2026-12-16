import { useEffect, useRef, useState } from 'react'
import { buildApiUrl } from '../../services/api/config'
import { creatorTemplatesApi } from '../../services/api/creatorTemplates'
import type { CheckpointGameplay } from './checkpointGameplay'

/** Same rules as POST /api/creator/images. */
export const LANDMARK_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const LANDMARK_IMAGE_MAX_BYTES = 2 * 1024 * 1024
const MAX_EDGE = 1600

/** The file itself when it fits; a phone photo over 2 MB is scaled down to a JPEG in the browser first. */
export async function prepareLandmarkImage(file: File): Promise<Blob> {
  if (!LANDMARK_IMAGE_TYPES.includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP image.')
  if (file.size <= LANDMARK_IMAGE_MAX_BYTES) return file
  const tooLarge = new Error('This image is larger than 2 MB. Choose a smaller image.')
  if (typeof createImageBitmap !== 'function') throw tooLarge
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob || blob.size > LANDMARK_IMAGE_MAX_BYTES) throw tooLarge
  return blob
}

/** Same limits as the API (NAVIGATION_CLUE_LIMITS in the backend Creator Template validation). */
export const NAVIGATION_CLUE_LIMITS = { nextLocation: 100, direction: 40, distance: 40, navigationClue: 500 } as const
type ClueField = keyof typeof NAVIGATION_CLUE_LIMITS
const DIRECTIONS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
const input = 'mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold outline-none focus:border-emerald-500'

/**
 * The clue participants follow from this checkpoint to the next one. Saved on this checkpoint's gameplay entry as the
 * flat fields the participant API already serves (nextLocation, direction, distance, navigationClue); participants see
 * it above the map once this checkpoint is completed, while the next checkpoint's marker stays hidden.
 */
export function NavigationClueFields({ value, destinationName, onChange }: {
  value: CheckpointGameplay; destinationName?: string; onChange: (value: CheckpointGameplay) => void
}) {
  const [upload, setUpload] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' })
  // Rendered per checkpoint (keyed by the editor): an upload finishing after the Creator moved on is discarded,
  // so an image can never attach to a different checkpoint than the one it was chosen for.
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  if (value.navigationMode === 'none') return null
  const imageId = typeof value.landmarkImageId === 'string' ? value.landmarkImageId : null
  const chooseImage = async (file: File | undefined) => {
    if (!file) return
    setUpload({ busy: true, error: '' })
    try {
      const saved = await creatorTemplatesApi.uploadImage(await prepareLandmarkImage(file))
      if (!alive.current) return
      onChange({ ...value, landmarkImageId: saved.id })
      setUpload({ busy: false, error: '' })
    } catch (error) {
      if (!alive.current) return
      setUpload({ busy: false, error: error instanceof Error && error.message ? error.message : 'The image could not be uploaded. Try again.' })
    }
  }
  const removeImage = () => { const next = { ...value }; delete next.landmarkImageId; onChange(next) }
  const text = (field: ClueField) => typeof value[field] === 'string' ? value[field] as string : ''
  const set = (field: ClueField, next: string) => {
    const updated = { ...value }
    if (next.trim()) updated[field] = next.slice(0, NAVIGATION_CLUE_LIMITS[field])
    else delete updated[field]
    onChange(updated)
  }
  const direction = text('direction')
  return <fieldset className="mt-5 space-y-4 rounded-xl border border-slate-200 p-4" aria-label="Navigation clue">
    <legend className="px-1 text-sm font-bold">Navigation clue{destinationName ? ` to ${destinationName}` : ''}</legend>
    <p className="text-sm text-slate-600">Shown to participants above the map after they complete this checkpoint. The next checkpoint is not marked on their map, so this clue is how they find it.</p>
    <label className="block text-sm font-bold">Destination name (story)
      <input className={input} maxLength={NAVIGATION_CLUE_LIMITS.nextLocation} value={text('nextLocation')} placeholder={destinationName ?? 'e.g. Stone Gate'} onChange={e => set('nextLocation', e.target.value)} />
    </label>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm font-bold">Direction
        <select className={input} value={direction} onChange={e => set('direction', e.target.value)}>
          <option value="">Not set</option>
          {direction && !DIRECTIONS.includes(direction) && <option value={direction}>{direction}</option>}
          {DIRECTIONS.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
      <label className="block text-sm font-bold">Distance
        <input className={input} maxLength={NAVIGATION_CLUE_LIMITS.distance} value={text('distance')} placeholder="e.g. 80 m" onChange={e => set('distance', e.target.value)} />
      </label>
    </div>
    <label className="block text-sm font-bold">Clue text
      <textarea className={`${input} min-h-24 py-3`} maxLength={NAVIGATION_CLUE_LIMITS.navigationClue} value={text('navigationClue')} placeholder="e.g. Follow the narrow lane toward the weathered stone gateway." onChange={e => set('navigationClue', e.target.value)} />
      <span className="mt-1 block text-xs font-normal text-slate-500">{text('navigationClue').length}/{NAVIGATION_CLUE_LIMITS.navigationClue}</span>
    </label>
    <div className="space-y-2" aria-label="Landmark reference image">
      <p className="text-sm font-bold">Landmark reference image</p>
      <p className="text-sm text-slate-600">{value.navigationMode === 'landmark' ? 'Participants compare this photo with what they see to recognise the landmark.' : 'Optional. Used by Landmark Recognition; shown with this clue when set.'} JPEG, PNG or WebP, up to 2 MB (larger photos are resized).</p>
      {imageId && <figure className="space-y-2">
        <img src={buildApiUrl(`/api/images/${imageId}`)} alt={`Landmark reference for ${text('nextLocation') || destinationName || 'the next checkpoint'}`} className="max-h-48 rounded-lg border border-slate-200 object-contain" />
        <button type="button" className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-bold" onClick={removeImage} disabled={upload.busy}>Remove image</button>
      </figure>}
      <label className="block text-sm font-bold">{imageId ? 'Replace image' : 'Upload image'}
        <input type="file" accept={LANDMARK_IMAGE_TYPES.join(',')} disabled={upload.busy} className="mt-2 block w-full text-sm"
          onChange={e => { void chooseImage(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      {upload.busy && <p role="status" className="text-sm text-slate-600">Uploading image…</p>}
      {upload.error && <p role="alert" className="text-sm font-bold text-rose-700">{upload.error}</p>}
    </div>
  </fieldset>
}
