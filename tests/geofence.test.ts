import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ARRIVED_ACCURACY_METERS, ARRIVED_RADIUS_METERS, completedMapCheckpoints, distanceMeters, evaluateProximity, firstCheckpointMarker, LOW_ACCURACY_METERS, PROXIMITY_RADIUS_METERS, readNotified, rememberNotified } from '../src/features/play/geofence.ts'

// One degree of latitude ≈ 111.195 km on the mean-radius sphere; metres north of a point are therefore exact enough here.
const north = (meters: number) => ({ latitude: 46.77 + meters / 111_195.08, longitude: 23.59 })
const target = { latitude: 46.77, longitude: 23.59 }
const fix = (meters: number, accuracyMeters = 5) => ({ ...north(meters), accuracyMeters, observedAt: 0 })

test('haversine distance is symmetric, zero at the same point and matches known distances', () => {
  assert.equal(distanceMeters(target, target), 0)
  assert.ok(Math.abs(distanceMeters(target, north(100)) - 100) < 0.01)
  assert.equal(distanceMeters(target, north(100)), distanceMeters(north(100), target))
  // Cluj-Napoca Piața Unirii → Cluj Arena ≈ 1.4 km.
  const d = distanceMeters({ latitude: 46.7697, longitude: 23.5900 }, { latitude: 46.7683, longitude: 23.5717 })
  assert.ok(d > 1350 && d < 1450, String(d))
})

test('the proximity threshold is 25 m, inclusive', () => {
  assert.equal(PROXIMITY_RADIUS_METERS, 25)
  assert.equal(evaluateProximity(fix(24.9), target).status, 'near')
  assert.equal(evaluateProximity(fix(30), target, distanceMeters(fix(30), target)).status, 'near') // boundary: distance == radius
  assert.equal(evaluateProximity(fix(25.5), target).status, 'far')
  assert.equal(evaluateProximity(fix(300), target).status, 'far')
})

test('imprecise readings never count as near', () => {
  assert.equal(evaluateProximity(fix(5, LOW_ACCURACY_METERS), target).status, 'near')
  assert.equal(evaluateProximity(fix(5, LOW_ACCURACY_METERS + 1), target).status, 'inaccurate')
  assert.equal(evaluateProximity(fix(5, Number.NaN), target).status, 'inaccurate')
})

test('"arrived" needs to be within 10 m with a reading precise to 15 m; otherwise it stays "near"', () => {
  assert.equal(ARRIVED_RADIUS_METERS, 10); assert.equal(ARRIVED_ACCURACY_METERS, 15)
  assert.equal(evaluateProximity(fix(9.9, 5), target).status, 'arrived')
  assert.equal(evaluateProximity(fix(9.9, 15), target).status, 'arrived')
  assert.equal(evaluateProximity(fix(9.9, 16), target).status, 'near')
  assert.equal(evaluateProximity(fix(10.5, 3), target).status, 'near')
  assert.equal(evaluateProximity(fix(2, 40), target).status, 'inaccurate')
})

test('the first checkpoint marker exists only while navigating to checkpoint 1', () => {
  const navigation = { location: 'START STATUE', target: { latitude: 46.1, longitude: 23.1, radiusMeters: 25 }, clue: null }
  const current = { checkpointId: 'c1', ordinal: 1, kind: 'regular' as const, playable: true, navigation }
  assert.deepEqual(firstCheckpointMarker({ stage: 'navigate', current }), { checkpointId: 'c1', ordinal: 1, kind: 'regular', name: 'START STATUE', latitude: 46.1, longitude: 23.1 })
  assert.equal(firstCheckpointMarker({ stage: 'navigate', current: { ...current, checkpointId: 'c2', ordinal: 2 } }), null)
  assert.equal(firstCheckpointMarker({ stage: 'personal', current }), null)
  assert.equal(firstCheckpointMarker({ stage: 'waiting', current }), null)
  assert.equal(firstCheckpointMarker({ stage: 'navigate', current: { ...current, navigation: { ...navigation, target: null } } }), null)
})

const checkpoint = (id: string, ordinal: number, completed: boolean) => ({ checkpointId: id, ordinal, kind: 'regular' as const, accessState: 'proximity_verified' as const, completed })
const done = (id: string, ordinal: number, position: { latitude: number; longitude: number } | null | undefined) =>
  ({ checkpointId: id, ordinal, kind: 'regular', location: `Place ${ordinal}`, position, storyObjective: null, completedAt: null })

test('only completed checkpoints with a server position reach the map; the unlocked next checkpoint never does', () => {
  const state = {
    checkpoints: [checkpoint('c1', 1, true), checkpoint('c2', 2, true), checkpoint('c3', 3, false), checkpoint('c4', 4, false)],
    history: [done('c2', 2, { latitude: 46.2, longitude: 23.2 }), done('c1', 1, { latitude: 46.1, longitude: 23.1 }),
      // Defensive: a history row for a checkpoint not completed, or the current one, is ignored.
      done('c3', 3, { latitude: 46.3, longitude: 23.3 }), done('c4', 4, { latitude: 46.4, longitude: 23.4 })],
    current: { checkpointId: 'c3', ordinal: 3, kind: 'regular' as const, playable: true, navigation: { location: 'Next', target: { latitude: 46.3, longitude: 23.3, radiusMeters: 25 }, clue: null } },
  }
  assert.deepEqual(completedMapCheckpoints(state).map(c => [c.checkpointId, c.name, c.latitude]), [['c1', 'Place 1', 46.1], ['c2', 'Place 2', 46.2]])
  assert.deepEqual(completedMapCheckpoints({ ...state, history: [done('c1', 1, null), done('c2', 2, undefined)] }), [])
  assert.deepEqual(completedMapCheckpoints({ ...state, checkpoints: state.checkpoints.map(c => ({ ...c, completed: false })) }), [])
})

test('the once-per-checkpoint memory is per Hunt and tolerates broken storage', () => {
  const data = new Map<string, string>()
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  assert.equal(readNotified(storage, 'h1').size, 0)
  rememberNotified(storage, 'h1', 'c1'); rememberNotified(storage, 'h1', 'c1'); rememberNotified(storage, 'h1', 'c2')
  assert.deepEqual([...readNotified(storage, 'h1')], ['c1', 'c2'])
  rememberNotified(storage, 'h1', 'c1', false)
  assert.deepEqual([...readNotified(storage, 'h1')], ['c2'])
  assert.equal(readNotified(storage, 'h2').size, 0)
  data.set('tedix:proximity-notified:h1', '{not json')
  assert.equal(readNotified(storage, 'h1').size, 0)
  assert.doesNotThrow(() => rememberNotified({ getItem: () => null, setItem: () => { throw new Error('quota') } }, 'h1', 'c1'))
})
