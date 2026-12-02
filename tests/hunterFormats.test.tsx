import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LiveHuntPlayPage } from '../src/pages/LiveHuntPlay'
import { ApiError } from '../src/services/api/client'
import type { PlayState, TeamStatus } from '../src/services/api/gameplay'

const api = vi.hoisted(() => ({ state: vi.fn(), arrive: vi.fn(), answerPersonal: vi.fn(), answerTeam: vi.fn(), answerCustom: vi.fn(), requestHelp: vi.fn(), leaderboard: vi.fn() }))
vi.mock('../src/services/api/gameplay', async original => ({ ...await original<typeof import('../src/services/api/gameplay')>(), gameplayApi: api }))
const member = (displayName: string, status: TeamStatus['members'][number]['status'], key: string | null, isYou = false, virtual = false) =>
  ({ participantId: virtual ? null : displayName, displayName, isYou, virtual, personalCompleted: status === 'ready' && !virtual, status, key })
const waiting: TeamStatus = { id: 't', name: 'Team 1', size: 2, hasTeamChallenge: true, ready: false, waitingFor: ['Ben'], openSlots: 0, attempts: 0, completed: false,
  members: [member('Ann', 'ready', 'LK', true), member('Ben', 'working', null)] }
const ready: TeamStatus = { ...waiting, ready: true, waitingFor: [], members: [member('Ann', 'ready', 'LK', true), member('Ben', 'ready', 'OD')] }
const base: PlayState = { huntId: 'h', participantId: 'Ann', huntName: 'Hunt', huntStatus: 'active', policyRevision: 'p', format: 'team',
  mission: { displayName: 'M', theme: null, name: 'M', signal: null, briefing: null, finishLocation: null }, score: 0, startedAt: null, finishedAt: null, durationMinutes: 60, history: [],
  checkpoints: [{ checkpointId: 'c1', ordinal: 1, kind: 'regular', accessState: 'proximity_verified', completed: false }], stage: 'team', team: waiting,
  current: { checkpointId: 'c1', ordinal: 1, kind: 'regular', playable: true, navigation: { location: 'X', target: null, clue: null }, story: { answerKeys: ['x'] },
    team: { teamKind: 'scrambled-word', teamPrompt: 'Rearrange', teamOptions: [], publicContributions: ['LK'] } } }
const next: PlayState = { ...base, score: 100, stage: 'navigate', team: { ...waiting, waitingFor: [] }, current: { ...base.current!, checkpointId: 'c2', ordinal: 2 },
  history: [{ checkpointId: 'c1', ordinal: 1, kind: 'regular', location: 'X', storyObjective: null, teamAnswer: 'LKOD', submittedBy: 'Ben', completedAt: null }] }
let root: Root, container: HTMLDivElement
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.resetAllMocks(); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals() })
const render = () => act(async () => root.render(<MemoryRouter initialEntries={['/hunts/h/play']}><Routes><Route path="/hunts/:huntId/play" element={<LiveHuntPlayPage />} /></Routes></MemoryRouter>))
const button = (text: string) => [...container.querySelectorAll('button')].find(b => b.textContent === text) as HTMLButtonElement
const type = (value: string) => act(async () => { const el = container.querySelector('[aria-label="Team answer"]')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) })
const poll = () => act(async () => { await vi.advanceTimersByTimeAsync(3000) })

const open = () => act(async () => button('Open team challenge').click())
const text = () => container.textContent!
test('shows the earned key after the personal challenge, then the shared progress', async () => {
  api.state.mockResolvedValue({ ...base, stage: 'personal', team: undefined, current: { ...base.current!, team: undefined, story: { title: 'Q', prompt: 'P', answerKeys: ['x'] } } }); await render()
  const input = container.querySelector('[aria-label="Your answer"]')!
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '72'); input.dispatchEvent(new Event('input', { bubbles: true })) })
  api.answerPersonal.mockResolvedValue({ correct: true, stage: 'personal', checkpointCompleted: false, state: { ...base, score: 25 } })
  await act(async () => button('Submit answer').click())
  for (const t of ['Private challenge complete', 'Correct.', 'You earned', 'LK', 'Your team contribution', '+25']) expect(text()).toContain(t)
  await act(async () => button('View team challenge').click())
  expect(text()).toContain('Your key: LK'); expect(text()).toContain('Other discoveries stay hidden')
})
test('progress waits with Open disabled; ready still hides other keys until the challenge is opened', async () => {
  api.state.mockResolvedValue({ ...base, current: { ...base.current!, team: undefined } }); await render()
  expect(text()).toContain('One teammate is still solving.'); expect(text()).toContain('Solving privately'); expect(button('Open team challenge').disabled).toBe(true)
  api.state.mockResolvedValue({ ...base, team: ready }); await poll()
  expect(text()).toContain('All contributions are ready.'); expect(text()).not.toContain('OD')
  await open()
  expect([...container.querySelectorAll('[aria-label="Team keys"] li')].map(li => li.textContent)).toEqual(['You: LK', 'Ben: OD'])
  expect(button('Verify team answer').disabled).toBe(true)
  await type('LKOD'); await poll(); expect((container.querySelector('[aria-label="Team answer"]') as HTMLInputElement).value).toBe('LKOD')
  expect(button('Verify team answer').disabled).toBe(false)
})
test('open slots show as solving teammates; Virtual Tedix is ready and its key appears by name', async () => {
  api.state.mockResolvedValue({ ...base, team: { ...waiting, size: 3, waitingFor: [], openSlots: 2, members: [member('Ann', 'ready', 'LK', true)] } }); await render()
  expect(text()).toContain('Two teammates are still solving.'); expect(text().match(/Solving privately/g)).toHaveLength(2)
  api.state.mockResolvedValue({ ...base, team: { ...ready, members: [member('Ann', 'ready', 'LK', true), member('Virtual Tedix', 'ready', 'OD', false, true)] } }); await poll(); await open()
  expect(text()).toContain('Virtual Tedix: OD')
})
test("a teammate's accepted answer appears for everyone and moves them on", async () => {
  api.state.mockResolvedValue({ ...base, team: ready }); await render()
  api.state.mockResolvedValue({ ...next, history: [{ ...next.history[0], storySuccess: 'Route unlocked.' }] }); await poll()
  for (const t of ['Access complete', 'Team answer', 'LKOD', '+100', 'Submitted by Ben', 'Route unlocked.']) expect(text()).toContain(t)
  await act(async () => button('Show next route').click())
  expect(button('Verify team answer')).toBeUndefined(); expect(button('Open team challenge')).toBeUndefined(); expect(api.answerTeam).not.toHaveBeenCalled()
})
test('the submitter sees the same result; a wrong answer is explained', async () => {
  api.state.mockResolvedValue({ ...base, team: ready }); await render(); await open(); await type('NO')
  api.answerTeam.mockResolvedValueOnce({ correct: false, stage: 'team', checkpointCompleted: false, state: { ...base, team: ready } })
    .mockResolvedValue({ correct: true, stage: 'team', checkpointCompleted: true, reveal: { teamAnswer: 'LKOD', storySuccess: 'Go!' }, state: next })
  await act(async () => button('Verify team answer').click()); expect(container.querySelector('[role="alert"]')!.textContent).toContain('Not quite')
  await act(async () => button('Verify team answer').click()); for (const t of ['LKOD', '+100', 'Go!']) expect(text()).toContain(t)
})
test('losing the race to a teammate shows the shared result, not an error', async () => {
  api.state.mockResolvedValue({ ...base, team: ready }); await render(); await open(); await type('LKOD')
  api.answerTeam.mockRejectedValue(new ApiError('x', 409, 'conflict', { error: 'stage_already_solved' })); api.state.mockResolvedValue(next)
  await act(async () => button('Verify team answer').click())
  expect(container.querySelector('[role="alert"]')).toBeNull(); expect(text()).toContain('Submitted by Ben')
})
test('a poll that started before an answer cannot roll the screen back', async () => {
  api.state.mockResolvedValue({ ...base, team: ready }); await render(); await open(); await type('LKOD')
  let late!: (s: PlayState) => void
  api.state.mockReturnValueOnce(new Promise(r => { late = r })); await poll()
  api.answerTeam.mockResolvedValue({ correct: true, stage: 'team', checkpointCompleted: true, reveal: { teamAnswer: 'LKOD' }, state: next })
  await act(async () => button('Verify team answer').click())
  await act(async () => late({ ...base, team: ready })); await act(async () => button('Show next route').click())
  expect(button('Verify team answer')).toBeUndefined(); expect(button('Open team challenge')).toBeUndefined()
})
test('Single Hunters have no team panel, team submission or team polling', async () => {
  api.state.mockResolvedValue({ ...base, format: 'solo', stage: 'personal', team: undefined, current: { ...base.current!, team: undefined, story: { title: 'Q', prompt: 'P', answerKeys: ['x'] } } })
  await render(); await poll(); await poll()
  expect(container.querySelector('[aria-label="Team progress"]')).toBeNull(); expect(button('Submit answer')).toBeTruthy(); expect(api.state).toHaveBeenCalledTimes(1)
})
