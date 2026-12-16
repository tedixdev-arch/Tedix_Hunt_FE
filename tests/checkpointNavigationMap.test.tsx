import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LiveHuntPlayPage } from '../src/pages/LiveHuntPlay'
import type { PlayState } from '../src/services/api/gameplay'

const mocks = vi.hoisted(() => ({ state: vi.fn(), arrive: vi.fn(), answerPersonal: vi.fn(), answerTeam: vi.fn(), answerCustom: vi.fn(), requestHelp: vi.fn(), leaderboard: vi.fn() }))
vi.mock('../src/services/api/gameplay', async original => ({ ...await original<typeof import('../src/services/api/gameplay')>(), gameplayApi: mocks }))
// The real map needs WebGL; this records exactly what the participant map is given.
const map = vi.hoisted(() => ({ calls: [] as Array<Record<string, any>> }))
vi.mock('../src/components/TedixMap', () => ({
  TedixMap: (props: Record<string, any>) => { map.calls.push(props); return <div data-map="participant" /> },
}))

type Watcher = { ok: PositionCallback; err?: PositionErrorCallback | null }
const geo = {
  watchers: new Map<number, Watcher>(), next: 1,
  watchPosition: vi.fn(), clearWatch: vi.fn(), getCurrentPosition: vi.fn(),
}
const position = (latitude: number, longitude: number, accuracy = 5) => ({ coords: { latitude, longitude, accuracy }, timestamp: Date.now() }) as unknown as GeolocationPosition
const positionError = (code: number) => ({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: '' }) as GeolocationPositionError
async function emit(latitude: number, longitude: number, accuracy = 5) { await act(async () => { for (const w of geo.watchers.values()) w.ok(position(latitude, longitude, accuracy)) }) }
async function fail(code: number) { await act(async () => { for (const w of geo.watchers.values()) w.err?.(positionError(code)) }) }

// CP1 (completed) and CP2 (unlocked, to be found). ~1 m of latitude ≈ 0.000009°.
const CP1 = { latitude: 46.7697, longitude: 23.5901 }
const CP2 = { latitude: 46.7731, longitude: 23.5868, radiusMeters: 25 }
const metresNorthOfCp2 = (m: number) => CP2.latitude + m * 0.000009

const checkpoints = (completed: number): PlayState['checkpoints'] => [1, 2, 3].map(n => ({ checkpointId: `c-${n}`, ordinal: n, kind: n === 3 ? 'finish' as const : 'regular' as const,
  accessState: n <= completed ? 'proximity_verified' as const : n === completed + 1 ? 'eligible_for_proximity' as const : 'not_yet_accessible' as const, completed: n <= completed }))
const base = {
  huntId: 'hunt-1', participantId: 'p-1', huntName: 'Signal Cluj', huntStatus: 'active' as const, policyRevision: 'pilot',
  mission: { displayName: 'Signal', theme: null, name: 'Restore the Signal', signal: 'SIGNAL', briefing: null, finishLocation: null },
  score: 500, startedAt: null, finishedAt: null, durationMinutes: 90,
}
const firstLeg = (format: 'team' | 'solo'): PlayState => ({ ...base, format, checkpoints: checkpoints(0), stage: 'navigate', history: [],
  current: { checkpointId: 'c-1', ordinal: 1, kind: 'regular', playable: true, navigation: { location: 'START STATUE', target: { ...CP1, radiusMeters: 25 }, clue: null } } })
const story = { kind: 'hidden-rule', title: 'Relay', prompt: 'Find the output.', storyObjective: 'Fix the relay.', answerKeys: ['x'] }
const personalAt1 = (format: 'team' | 'solo'): PlayState => ({ ...firstLeg(format), stage: 'personal',
  checkpoints: checkpoints(0).map(c => c.ordinal === 1 ? { ...c, accessState: 'proximity_verified' } : c),
  current: { ...firstLeg(format).current!, navigation: { ...firstLeg(format).current!.navigation, target: null }, story, personalAttempts: 0 } })
const teamAt1: PlayState = { ...personalAt1('team'), stage: 'team',
  current: { ...personalAt1('team').current!, personalReveal: { personalContribution: 'KEY-A' }, team: { teamPrompt: 'Combine the keys', teamOptions: [], publicContributions: ['You: KEY-A'] } } }
const secondLeg = (format: 'team' | 'solo'): PlayState => ({ ...base, format, checkpoints: checkpoints(1), stage: 'navigate', score: 700,
  history: [{ checkpointId: 'c-1', ordinal: 1, kind: 'regular', location: 'START STATUE', position: CP1, storyObjective: 'Fix the relay.', completedAt: null }],
  current: { checkpointId: 'c-2', ordinal: 2, kind: 'regular', playable: true,
    navigation: { location: 'HIDDEN LIBRARY', target: CP2, clue: { nextLocation: 'Where the books sleep', direction: 'North', distance: null, navigationClue: 'Walk toward the old pages.', navigationMode: null } } } })

let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.resetAllMocks(); map.calls = []; sessionStorage.clear()
  geo.watchers.clear()
  geo.watchPosition.mockImplementation((ok: PositionCallback, err?: PositionErrorCallback | null) => { const id = geo.next++; geo.watchers.set(id, { ok, err }); return id })
  geo.clearWatch.mockImplementation((id: number) => { geo.watchers.delete(id) })
  Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
async function render() {
  await act(async () => root.render(<MemoryRouter initialEntries={['/hunts/hunt-1/play']}><Routes><Route path="/hunts/:huntId/play" element={<LiveHuntPlayPage />} /></Routes></MemoryRouter>))
}
const button = (text: string) => [...container.querySelectorAll('button')].find(b => b.textContent === text)
const lastMap = () => map.calls[map.calls.length - 1]
const nearShown = () => container.textContent!.includes("You're at the checkpoint!")
const oldArrivalAlert = () => /You have reached Checkpoint/.test(container.textContent!)
const personalAt2 = (format: 'team' | 'solo'): PlayState => { const leg = secondLeg(format)
  return { ...leg, stage: 'personal', checkpoints: leg.checkpoints.map(c => c.ordinal === 2 ? { ...c, accessState: 'proximity_verified' } : c),
    current: { ...leg.current!, navigation: { ...leg.current!.navigation, target: null }, story, personalAttempts: 0 } } }
async function type(label: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
}

test('the navigation map shows only completed checkpoints; the unlocked next checkpoint is never given to it', async () => {
  mocks.state.mockResolvedValue(secondLeg('team'))
  await render()
  await emit(CP1.latitude + 0.001, CP1.longitude)
  expect(lastMap().checkpoints).toEqual([expect.objectContaining({ checkpointNumber: 1, latitude: CP1.latitude, longitude: CP1.longitude })])
  expect(lastMap().checkpointRadii).toBe(false)
  expect(lastMap().userPosition).toMatchObject({ latitude: CP1.latitude + 0.001, accuracyMeters: 5 })
  // Nothing the map receives, including its starting camera, comes from the next checkpoint.
  expect(lastMap().initialLatitude).toBe(CP1.latitude)
  expect(JSON.stringify(map.calls)).not.toContain(String(CP2.latitude))
  expect(JSON.stringify(map.calls)).not.toContain('HIDDEN LIBRARY')
  expect(JSON.stringify(map.calls)).not.toContain('start here')
  // The Creator's Next Checkpoint / Navigation clue for checkpoint 2 is shown above the map.
  const card = container.querySelector('[aria-label="Your next destination"]')!
  expect(card.textContent).toContain('Checkpoint 2 of 3 / route unlocked')
  expect(card.textContent).toContain('Where the books sleep')
  expect(card.textContent).toContain('Walk toward the old pages.')
  expect(card.textContent).toContain('North')
  // It sits above the map.
  expect(card.compareDocumentPosition(container.querySelector('[aria-label="Navigation map"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  // A compass direction gets the template flow's live compass, pointing at the Creator's direction.
  expect(card.querySelector('.live-compass [aria-label="Target North"]')).toBeTruthy()
  // No exact distance read-out or external directions to the hidden target.
  expect(container.textContent).not.toMatch(/Distance to checkpoint/)
  expect(container.querySelector(`a[href*="${CP2.latitude}"]`)).toBeNull()
  expect(button("I'm here")).toBeTruthy()
})

test('entering 25 m shows the notification once before "I\'m here"; it never checks in by itself', async () => {
  mocks.state.mockResolvedValue(secondLeg('team'))
  await render()
  expect(geo.watchPosition).toHaveBeenCalledTimes(1)
  await emit(metresNorthOfCp2(200), CP2.longitude); await emit(metresNorthOfCp2(30), CP2.longitude)
  expect(nearShown()).toBe(false)
  await emit(metresNorthOfCp2(18), CP2.longitude)
  expect(nearShown()).toBe(true)
  expect(container.textContent).toContain('tap “I\'m here” to check in')
  // Still navigating: nothing was confirmed and no challenge started.
  expect(button("I'm here")).toBeTruthy()
  expect(mocks.arrive).not.toHaveBeenCalled(); expect(mocks.answerPersonal).not.toHaveBeenCalled()
  expect(container.textContent).not.toContain('Find the output.')
  await act(async () => button('Got it')!.click())
  expect(nearShown()).toBe(false)
  // Staying inside (including jitter around the edge, and a refresh) does not repeat it.
  await emit(metresNorthOfCp2(10), CP2.longitude); await emit(metresNorthOfCp2(24), CP2.longitude); await emit(metresNorthOfCp2(30), CP2.longitude); await emit(metresNorthOfCp2(20), CP2.longitude)
  expect(nearShown()).toBe(false)
  act(() => root.unmount()); root = createRoot(container)
  await render(); await emit(metresNorthOfCp2(15), CP2.longitude)
  expect(nearShown()).toBe(false)
  // Walking away (beyond 35 m) and coming back shows it again, once.
  await emit(metresNorthOfCp2(80), CP2.longitude); await emit(metresNorthOfCp2(12), CP2.longitude)
  expect(nearShown()).toBe(true)
  expect(mocks.arrive).not.toHaveBeenCalled()
})

test('"I\'m here" confirms arrival through the server and opens the challenge without the old arrival alert', async () => {
  mocks.state.mockResolvedValueOnce(secondLeg('solo')).mockResolvedValue(personalAt2('solo'))
  mocks.arrive.mockResolvedValue({})
  geo.getCurrentPosition.mockImplementation((ok: PositionCallback) => ok(position(metresNorthOfCp2(5), CP2.longitude, 4)))
  await render()
  await emit(metresNorthOfCp2(5), CP2.longitude, 4)
  expect(nearShown()).toBe(true)
  await act(async () => button("I'm here")!.click())
  expect(mocks.arrive).toHaveBeenCalledTimes(1)
  expect(container.textContent).toContain('Find the output.')
  expect(oldArrivalAlert()).toBe(false); expect(nearShown()).toBe(false)
  // A refresh lands on the same challenge; the server state is the source of truth.
  act(() => root.unmount()); root = createRoot(container)
  await render()
  expect(container.textContent).toContain('Find the output.'); expect(mocks.arrive).toHaveBeenCalledTimes(1)
})

test('on joining, the first checkpoint is on the map and nothing else is', async () => {
  mocks.state.mockResolvedValue(firstLeg('team'))
  await render()
  expect(lastMap().checkpoints).toEqual([expect.objectContaining({ checkpointNumber: 1, name: 'START STATUE (start here)', latitude: CP1.latitude, longitude: CP1.longitude })])
  expect(lastMap().initialLatitude).toBe(CP1.latitude)
  const card = container.querySelector('[aria-label="Your next destination"]')!
  expect(card.textContent).toContain('Checkpoint 1 of 3 / meeting point')
  expect(card.querySelector('.live-compass')).toBeNull()
  expect(card.textContent).toContain('Head to the marked meeting point on the map to begin.')
  expect(card.textContent).toContain('START STATUE')
  // Within 25 m of the first checkpoint the same notification appears; arrival is still the participant's tap.
  await emit(CP1.latitude + 18 * 0.000009, CP1.longitude)
  expect(nearShown()).toBe(true)
  expect(mocks.arrive).not.toHaveBeenCalled()
})

test('a low-accuracy reading cannot trigger the notification and says the signal is weak', async () => {
  mocks.state.mockResolvedValue(secondLeg('solo'))
  await render()
  await emit(metresNorthOfCp2(5), CP2.longitude, 80)
  expect(nearShown()).toBe(false)
  expect(container.textContent).toContain('GPS signal is weak')
})

test('permission denied, location services off, lost signal and unsupported devices are explained', async () => {
  mocks.state.mockResolvedValue(firstLeg('solo'))
  await render()
  expect(container.textContent).toContain('Finding your location')
  // First checkpoint: its meeting point is on the map even before the participant's position is known.
  expect(lastMap().checkpoints.map((c: { checkpointNumber: number }) => c.checkpointNumber)).toEqual([1])
  await fail(1)
  expect(container.textContent).toContain('Location access is blocked')
  await fail(2)
  expect(container.textContent).toContain("We can't read your location. Turn on location services")
  await emit(46.7, 23.5); expect(container.textContent).not.toMatch(/blocked|can't read/)
  expect(lastMap().userPosition).toMatchObject({ latitude: 46.7 })
  await fail(2)
  expect(container.textContent).toContain('GPS signal lost')

  act(() => root.unmount()); root = createRoot(container)
  Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true })
  delete (navigator as { geolocation?: unknown }).geolocation
  await render()
  expect(container.textContent).toContain("This device can't share its location")
})

test('team hunt: Personal alone keeps the participant at the checkpoint; Team completion unlocks the next leg and its map', async () => {
  mocks.state.mockResolvedValue(personalAt1('team'))
  mocks.answerPersonal.mockResolvedValue({ correct: true, stage: 'personal', checkpointCompleted: false, reveal: { successText: 'Nice.' }, state: teamAt1 })
  mocks.answerTeam.mockResolvedValue({ correct: true, stage: 'team', checkpointCompleted: true, reveal: { storySuccess: 'Relay restored.', teamAnswer: null }, state: secondLeg('team') })
  await render()
  // No monitoring or map while a challenge is open.
  expect(geo.watchPosition).not.toHaveBeenCalled(); expect(map.calls).toHaveLength(0)
  await type('Your answer', '72'); await act(async () => button('Submit answer')!.click())
  await act(async () => button('Continue')!.click())
  expect(container.textContent).toContain('Combine the keys')
  expect(geo.watchPosition).not.toHaveBeenCalled(); expect(map.calls).toHaveLength(0)
  expect(container.textContent).not.toContain('Walk toward the old pages.')

  await type('Team answer', 'SIGNAL'); await act(async () => button('Submit answer')!.click())
  expect(container.textContent).toContain('Checkpoint complete!')
  await act(async () => button('Continue')!.click())
  expect(container.textContent).toContain('Walk toward the old pages.')
  expect(geo.watchPosition).toHaveBeenCalledTimes(1)
  expect(lastMap().checkpoints.map((c: { checkpointNumber: number }) => c.checkpointNumber)).toEqual([1])
})

test('single-hunter hunt: Personal completion unlocks the next leg without any Team challenge', async () => {
  mocks.state.mockResolvedValue(personalAt1('solo'))
  mocks.answerPersonal.mockResolvedValue({ correct: true, stage: 'personal', checkpointCompleted: true, reveal: { successText: 'Nice.' }, state: secondLeg('solo') })
  await render()
  expect(geo.watchPosition).not.toHaveBeenCalled()
  await type('Your answer', '72'); await act(async () => button('Submit answer')!.click())
  expect(container.textContent).toContain('Checkpoint complete!')
  expect(container.textContent).not.toMatch(/Team challenge|Team answer/)
  await act(async () => button('Continue')!.click())
  expect(container.textContent).toContain('Walk toward the old pages.')
  expect(lastMap().checkpoints.map((c: { checkpointNumber: number }) => c.checkpointNumber)).toEqual([1])
  expect(mocks.answerTeam).not.toHaveBeenCalled()
})

test('checking in still goes through the server, and leaving navigation stops location tracking', async () => {
  mocks.state.mockResolvedValueOnce(secondLeg('team'))
  mocks.state.mockResolvedValue({ ...secondLeg('team'), stage: 'personal', current: { ...secondLeg('team').current!, story, personalAttempts: 0 } })
  mocks.arrive.mockResolvedValue({})
  geo.getCurrentPosition.mockImplementation((ok: PositionCallback) => ok(position(metresNorthOfCp2(3), CP2.longitude, 4)))
  await render()
  expect(geo.watchers.size).toBe(1)
  await act(async () => button("I'm here")!.click())
  expect(mocks.arrive).toHaveBeenCalledWith('hunt-1', 'c-2', expect.objectContaining({ latitude: metresNorthOfCp2(3), longitude: CP2.longitude, accuracyMeters: 4 }))
  expect(container.textContent).toContain('Find the output.')
  expect(geo.clearWatch).toHaveBeenCalled(); expect(geo.watchers.size).toBe(0)
})

test('a checkpoint whose Creator left the clue text empty still gets a visible card', async () => {
  const leg = secondLeg('team')
  mocks.state.mockResolvedValue({ ...leg, current: { ...leg.current!, navigation: { ...leg.current!.navigation, clue: { nextLocation: null, direction: null, distance: null, navigationClue: null, navigationMode: null } } } })
  await render()
  const card = container.querySelector('[aria-label="Your next destination"]')!
  expect(card.textContent).toContain('HIDDEN LIBRARY')
  expect(card.textContent).toContain('Follow the story to find your next checkpoint.')
})

const withMode = (navigationMode: string, direction: string | null = 'NW') => { const leg = secondLeg('solo')
  return { ...leg, current: { ...leg.current!, navigation: { ...leg.current!.navigation, clue: { nextLocation: 'STONE GATE', direction, distance: '80 m', navigationClue: 'Follow the narrow lane.', navigationMode } } } } }
const clueCard = () => container.querySelector('[aria-label="Your next destination"]')!

test('the clue visual follows the Creator\'s navigation mode', async () => {
  mocks.state.mockResolvedValue(withMode('compass')); await render()
  expect(clueCard().querySelector('.compass-readout')!.textContent).toBe('NW80 m')
  expect(clueCard().querySelector('[aria-label="Target NW"]')).toBeTruthy()
  act(() => root.unmount()); root = createRoot(container)
  mocks.state.mockResolvedValue(withMode('landmark')); await render()
  expect(clueCard().querySelector('[aria-label="Landmark route"]')).toBeTruthy(); expect(clueCard().querySelector('.live-compass')).toBeNull()
  act(() => root.unmount()); root = createRoot(container)
  mocks.state.mockResolvedValue(withMode('decoded-route')); await render()
  expect(clueCard().querySelector('.decoded-route')!.textContent).toContain('NW')
  act(() => root.unmount()); root = createRoot(container)
  mocks.state.mockResolvedValue(withMode('map', null)); await render()
  expect(clueCard().querySelector('.live-compass, .decoded-route, .signal-strength')).toBeNull()
})

test('a landmark clue shows the Creator\'s reference image above the map; without one it keeps the text visual', async () => {
  const leg = withMode('landmark', null)
  mocks.state.mockResolvedValue({ ...leg, current: { ...leg.current!, navigation: { ...leg.current!.navigation, clue: { ...leg.current!.navigation.clue!, landmarkImageUrl: '/api/images/img-2' } } } })
  await render()
  const img = clueCard().querySelector<HTMLImageElement>('[aria-label="Landmark reference image"] img')!
  expect(img.getAttribute('src')).toMatch(/\/api\/images\/img-2$/)
  expect(img.alt).toBe('Landmark to find: STONE GATE')
  expect(clueCard().textContent).toContain('Follow the narrow lane.')
  expect(clueCard().querySelector('[aria-label="Landmark route"]')).toBeNull()
  expect(clueCard().compareDocumentPosition(container.querySelector('[aria-label="Navigation map"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  // The map never receives the image or the hidden checkpoint.
  expect(JSON.stringify(map.calls)).not.toContain('img-2')
  act(() => root.unmount()); root = createRoot(container)
  mocks.state.mockResolvedValue(withMode('landmark', null)); await render()
  expect(clueCard().querySelector('img')).toBeNull()
  expect(clueCard().querySelector('[aria-label="Landmark route"]')).toBeTruthy()
})

test('the signal-strength visual rises with the participant\'s own proximity band', async () => {
  mocks.state.mockResolvedValue(withMode('signal-strength')); await render()
  const bars = () => clueCard().querySelectorAll('.signal-strength span.active').length
  expect(bars()).toBe(1)
  await emit(metresNorthOfCp2(200), CP2.longitude); expect(bars()).toBe(2)
  await emit(metresNorthOfCp2(18), CP2.longitude); expect(bars()).toBe(4)
  await emit(metresNorthOfCp2(3), CP2.longitude, 5); expect(bars()).toBe(5)
  expect(clueCard().textContent).toContain('LOCKED')
  expect(mocks.arrive).not.toHaveBeenCalled()
})
