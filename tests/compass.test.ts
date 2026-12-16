import assert from 'node:assert/strict'
import { test } from 'node:test'
import { directionDegrees } from '../src/features/play/compass.ts'

test('compass directions from the Creator turn into an arrow bearing; free text does not', () => {
  assert.equal(directionDegrees('N'), 0)
  assert.equal(directionDegrees('nw'), 315)
  assert.equal(directionDegrees('North'), 0)
  assert.equal(directionDegrees('South-West'), 225)
  assert.equal(directionDegrees('NNW'), 337.5)
  assert.equal(directionDegrees('towards the river'), null)
  assert.equal(directionDegrees(null), null)
})
