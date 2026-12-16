import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ParticipantNavigationMap } from '../src/features/play/ParticipantNavigationMap'

const mocks = vi.hoisted(() => ({ maps: [] as any[], markers: [] as any[] }))
vi.mock('mapbox-gl', () => ({ default: {
  Map: class {
    options: any
    handlers = new Map<string, Set<(...args: any[]) => void>>()
    sources = new Map<string, any>()
    layers = new Map<string, any>()
    flyTo = vi.fn(); remove = vi.fn(); resize = vi.fn()
    constructor(options: unknown) { this.options = options; mocks.maps.push(this) }
    on(event: string, handler: (...args: any[]) => void) { if (!this.handlers.has(event)) this.handlers.set(event, new Set()); this.handlers.get(event)!.add(handler) }
    off(event: string, handler: (...args: any[]) => void) { this.handlers.get(event)?.delete(handler) }
    isStyleLoaded() { return true }
    getSource(id: string) { return this.sources.get(id) }
    addSource(id: string, source: any) { this.sources.set(id, { ...source, setData: vi.fn((data: unknown) => { this.sources.get(id).data = data }) }) }
    removeSource(id: string) { this.sources.delete(id) }
    getLayer(id: string) { return this.layers.get(id) }
    addLayer(layer: any) { this.layers.set(layer.id, layer) }
    removeLayer(id: string) { this.layers.delete(id) }
  },
  Marker: class {
    element: HTMLElement
    coordinates?: number[]
    constructor({ element }: { element: HTMLElement }) { this.element = element; mocks.markers.push(this) }
    setLngLat(coordinates: number[]) { this.coordinates = coordinates; return this }
    addTo() { document.body.append(this.element); return this }
    remove() { this.element.remove() }
    on() { return this }
  },
} }))

let container: HTMLDivElement, root: Root
beforeEach(() => {
  mocks.maps.length = 0; mocks.markers.length = 0
  vi.stubEnv('VITE_MAPBOX_ACCESS_TOKEN', 'test-public-token')
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; vi.unstubAllEnvs(); vi.unstubAllGlobals() })

const completed = [{ checkpointId: 'c-1', ordinal: 1, kind: 'regular', name: 'Statue', latitude: 46.7697, longitude: 23.5901 }]
const fix = (latitude: number, accuracyMeters = 6) => ({ latitude, longitude: 23.59, accuracyMeters, observedAt: 0 })

test('completed checkpoints are plain markers without radii, and the live position moves one dot in place', async () => {
  await act(async () => root.render(<ParticipantNavigationMap completed={completed} fix={fix(46.771)} />))
  const map = mocks.maps[0]
  expect(map.options.center).toEqual([23.5901, 46.7697])
  expect(document.querySelector('[aria-label="Select checkpoint 1: Statue (completed)"]')).toBeTruthy()
  expect(map.sources.has('tedix-checkpoint-radii')).toBe(false)
  const dots = () => mocks.markers.filter(m => m.element.dataset.userPosition === 'true')
  expect(dots()).toHaveLength(1)
  expect(dots()[0].coordinates).toEqual([23.59, 46.771])
  expect(map.sources.has('tedix-user-accuracy')).toBe(true)

  await act(async () => root.render(<ParticipantNavigationMap completed={completed} fix={fix(46.772, 12)} />))
  expect(dots()).toHaveLength(1)
  expect(dots()[0].coordinates).toEqual([23.59, 46.772])
  // The accuracy circle follows: centred on the new reading with the new 12 m radius (north edge ≈ +12 m).
  const ring: number[][] = map.sources.get('tedix-user-accuracy').data.geometry.coordinates[0]
  expect(ring[0][1] - 46.772).toBeCloseTo(12 / 111_195, 6)
  expect(ring[32][1] - 46.772).toBeCloseTo(-12 / 111_195, 6)

  await act(async () => root.render(<ParticipantNavigationMap completed={completed} fix={null} />))
  expect(document.querySelector('[data-user-position]')).toBeNull()
  expect(map.sources.has('tedix-user-accuracy')).toBe(false)
})

test('recentring flies to the participant, never to a checkpoint that is not completed', async () => {
  await act(async () => root.render(<ParticipantNavigationMap completed={[]} fix={fix(46.78)} />))
  const map = mocks.maps[0]
  expect(map.options.center).toEqual([23.59, 46.78])
  await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === 'Centre on me')!.click())
  expect(map.flyTo).toHaveBeenCalledWith(expect.objectContaining({ center: [23.59, 46.78] }))
})

test('without completed checkpoints or a location there is no map yet', async () => {
  await act(async () => root.render(<ParticipantNavigationMap completed={[]} fix={null} />))
  expect(mocks.maps).toHaveLength(0)
  expect(container.textContent).toContain('The map appears once your location is found.')
})
