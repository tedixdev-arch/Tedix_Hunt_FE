import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ceremonyView, HuntResultsView, OrganizerResultsPanel, ordinal, serverOffset } from '../src/features/play/ResultsCeremony'
import { AdminRewardInventoryPage } from '../src/pages/AdminPrizes'
import { LiveHuntPlayPage } from '../src/pages/LiveHuntPlay'
import { ApiError } from '../src/services/api/client'
import type { CeremonyStep, HuntResults, Prize, ResultAward } from '../src/services/api/prizes'

const prizes = vi.hoisted(() => ({ create: vi.fn(), results: vi.fn(), setClaimStatus: vi.fn(), list: vi.fn(), scopeOptions: vi.fn(), setStatus: vi.fn(), specialAwardTypes: vi.fn(), adminAwards: vi.fn() }))
const gameplay = vi.hoisted(() => ({ state: vi.fn() }))
const geo = vi.hoisted(() => ({ countries: vi.fn(), regions: vi.fn(), browse: vi.fn(), subregions: vi.fn(), city: vi.fn() }))
vi.mock('../src/services/api/geography', async original => ({ ...await original<typeof import('../src/services/api/geography')>(), geographyApi: geo }))
vi.mock('../src/services/api/prizes', async original => ({ ...await original<typeof import('../src/services/api/prizes')>(), prizesApi: prizes }))
vi.mock('../src/services/api/gameplay', async original => ({ ...await original<typeof import('../src/services/api/gameplay')>(), gameplayApi: gameplay }))
vi.mock('../src/pages/AdminConsole', () => ({ AdminShell: ({ children }: { children: unknown }) => <div>{children as never}</div> }))

let root: Root, container: HTMLDivElement
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.resetAllMocks()
  container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.useRealTimers() })
const render = async (node: JSX.Element) => act(async () => root.render(<MemoryRouter>{node}</MemoryRouter>))
const button = (text: string) => [...container.querySelectorAll('button')].find(b => b.textContent === text) as HTMLButtonElement

// The schedule the API produces for 10 ranks and 4 Special Awards (TedixHunt Prize allocation document).
const steps: CeremonyStep[] = [{ at: 0, type: 'intro' }, { at: 5, type: 'countdown' },
  ...[10, 9, 8, 7, 6].map((rank, i) => ({ at: 10 + i * 2, type: 'place' as const, rank })),
  ...[5, 4, 3, 2, 1].map((rank, i) => ({ at: 23 + i * 5, type: 'place' as const, rank })),
  ...['s1', 's2', 's3', 's4'].map((awardId, i) => ({ at: 48 + i * 5, type: 'special' as const, awardId })),
  { at: 68, type: 'final' }]

test('ceremony frames follow the document timeline', () => {
  expect(ceremonyView(steps, 68, 2).phase).toBe('locked')
  expect(ceremonyView(steps, 68, 6)).toMatchObject({ phase: 'countdown', countdown: 4 })
  expect(ceremonyView(steps, 68, 10.5).latest).toMatchObject({ rank: 10 })
  expect(ceremonyView(steps, 68, 19).latest).toMatchObject({ rank: 6 })
  expect(ceremonyView(steps, 68, 22.9).latest).toMatchObject({ rank: 6 }) // 5-second pause before 5th
  expect(ceremonyView(steps, 68, 23).latest).toMatchObject({ rank: 5 })
  expect(ceremonyView(steps, 68, 43).latest).toMatchObject({ rank: 1 })
  expect(ceremonyView(steps, 68, 63).latest).toMatchObject({ type: 'special', awardId: 's4' })
  expect(ceremonyView(steps, 68, 63).revealed).toHaveLength(14)
  expect(ceremonyView(steps, 68, 68).phase).toBe('final')
  expect(serverOffset('2026-12-01T10:00:05.000Z', Date.parse('2026-12-01T10:00:00.000Z'))).toBe(5000)
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd'])
})

const award = (over: Partial<ResultAward>): ResultAward => ({ id: 'a1', awardType: 'place', place: 1, specialTypeKey: null, awardName: '1st place', prizeName: 'Book', prizeDescription: null,
  prizeKind: 'physical', distribution: 'shared', unitsPerRecipient: 1, winnerName: 'Ana', winnerRank: 1, winnerScore: 90, accuracy: null, isYou: false, ...over })
function ready(startedSecondsAgo: number, over: Partial<Extract<HuntResults, { ready: true }>> = {}): HuntResults {
  const now = new Date()
  const entries = Array.from({ length: 6 }, (_, i) => ({ rank: i + 1, competitorId: `c${i + 1}`, displayName: `Hunter ${i + 1}`, score: 100 - i * 10, finishedAt: null, members: [], isYou: i === 0, placePrize: i === 0 ? 'Book' : null }))
  const special = award({ id: 's1', awardType: 'special', place: null, specialTypeKey: 'personal-precision', awardName: 'Personal Challenge Accuracy', prizeName: 'Pen', winnerName: 'Hunter 3', winnerRank: 3, accuracy: 0.92 })
  const mine = award({ id: 'a1', winnerName: 'Hunter 1', isYou: true, logisticsMethod: 'organization_pickup', logisticsInstructions: 'Room 12 on Monday', claimStatus: 'ready', status: 'awarded' })
  return { ready: true, huntId: 'h1', huntName: 'City Quest', huntStatus: 'finished', closesAt: null, serverNow: now.toISOString(), competitorKind: 'participant', closedReason: 'organizer',
    lockedAt: now.toISOString(), ceremonyStartsAt: new Date(now.getTime() - startedSecondsAgo * 1000).toISOString(),
    ceremony: { steps: [steps[0], steps[1], { at: 10, type: 'place', rank: 6 }, ...[5, 4, 3, 2, 1].map((rank, i) => ({ at: 15 + i * 5, type: 'place' as const, rank })), { at: 40, type: 'special', awardId: 's1' }, { at: 45, type: 'final' }], finalAt: 45 },
    entries, awards: [mine, special], myAwards: [mine], canManage: false, ...over }
}

test('a refresh mid-ceremony resumes at the same reveal, then shows final results and my prize logistics', async () => {
  prizes.results.mockResolvedValue(ready(21))
  await render(<HuntResultsView huntId="h1" finished />)
  expect(container.textContent).toContain('4th place') // revealed at 20s; 3rd is due at 25s
  expect(container.textContent).toContain('Hunter 4')
  expect(container.textContent).not.toContain('Hunter 1')
  act(() => root.unmount()); root = createRoot(container)
  prizes.results.mockResolvedValue(ready(60))
  await render(<HuntResultsView huntId="h1" finished />)
  expect(container.textContent).toContain('Final results')
  expect(container.textContent).toContain('Your prizes')
  expect(container.textContent).toContain('Collect from the school or organization: Room 12 on Monday')
  expect(container.textContent).toContain('Status: Ready to collect')
  expect(container.textContent).toContain('Personal Challenge Accuracy')
  expect(container.textContent).toContain('92% accuracy')
  await act(async () => button('Replay the reveal').click())
  expect(container.textContent).toContain('Scores are locked')
})

test('before scores lock, participants see a server-time countdown', async () => {
  const now = Date.now()
  prizes.results.mockResolvedValue({ ready: false, huntId: 'h1', huntName: 'City Quest', huntStatus: 'active', closesAt: new Date(now + 125_000).toISOString(), serverNow: new Date(now).toISOString() })
  await render(<HuntResultsView huntId="h1" finished />)
  expect(container.textContent).toContain('Waiting for the other teams')
  expect(container.querySelector('[role="timer"]')?.textContent).toMatch(/^2:0[45]$/)
})

test('play closed by the Organizer switches the participant to the results', async () => {
  gameplay.state.mockRejectedValue(new ApiError('Conflict', 409, 'conflict', { error: 'invalid_hunt_state' }))
  prizes.results.mockResolvedValue(ready(2))
  await act(async () => root.render(<MemoryRouter initialEntries={['/play/h1']}><Routes><Route path="/play/:huntId" element={<LiveHuntPlayPage />} /></Routes></MemoryRouter>))
  expect(prizes.results).toHaveBeenCalledWith('h1')
  expect(container.textContent).toContain('Scores are locked')
})

test('organizers close when everyone finished and track prize hand-over', async () => {
  const onClose = vi.fn()
  prizes.results.mockResolvedValue({ ready: false, huntId: 'h1', huntName: 'City Quest', huntStatus: 'active', closesAt: null, serverNow: new Date().toISOString(), allFinished: true, canManage: true })
  await render(<OrganizerResultsPanel huntId="h1" huntStatus="active" busy={false} onClose={onClose} />)
  await act(async () => button('End Hunt and reveal winners').click())
  expect(onClose).toHaveBeenCalled()

  prizes.results.mockResolvedValue(ready(100, { canManage: true }))
  prizes.setClaimStatus.mockResolvedValue({ id: 'a1', claimStatus: 'handed_over' })
  await render(<OrganizerResultsPanel huntId="h1" huntStatus="finished" busy={false} onClose={onClose} />)
  expect(container.textContent).toContain('Results and prizes')
  const select = container.querySelector<HTMLSelectElement>('select[aria-label^="Hand-over status"]')!
  await act(async () => { select.value = 'handed_over'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  expect(prizes.setClaimStatus).toHaveBeenCalledWith('h1', 'a1', 'handed_over')
})

test('Admin blocks a prize only with a reason', async () => {
  const prize: Prize = { id: 'p1', pool: 'general', name: 'Museum pass', description: null, kind: 'physical', quantityTotal: 10, quantityUsed: 3, quantityAvailable: 7,
    scope: { country: null, region: null, city: null, organizationId: null, huntId: null }, ownerOrganizationId: null, ownerOrganizationName: null, status: 'active', statusReason: null, canManage: true }
  prizes.list.mockResolvedValue([prize]); prizes.scopeOptions.mockResolvedValue({ organizations: [] }); prizes.setStatus.mockResolvedValue({ ...prize, status: 'blocked' })
  await render(<AdminRewardInventoryPage />)
  expect(container.textContent).toContain('Museum pass')
  await act(async () => button('Block').click())
  expect(button('Block prize').disabled).toBe(true)
  const input = [...container.querySelectorAll('label')].find(l => l.textContent?.startsWith('Why is this prize'))!.querySelector('input')!
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Not suitable for children'); input.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => button('Block prize').click())
  expect(prizes.setStatus).toHaveBeenCalledWith('p1', 'block', 'Not suitable for children')
})

test('Dedicated prize scope uses the catalog Country, County and City dropdowns and saves names', async () => {
  geo.countries.mockResolvedValue({ countries: [{ code: 'RO', displayName: 'Romania' }, { code: 'FR', displayName: 'France' }] })
  geo.regions.mockResolvedValue({ regions: [{ countryCode: 'RO', admin1Code: '13', displayName: 'Cluj' }, { countryCode: 'RO', admin1Code: '10', displayName: 'Bucharest' }], regionLabel: 'County', metadataStatus: 'ready', nextAfter: null })
  const city = (name: string, id: string) => ({ geographicId: id, countryCode: 'RO', countryDisplayName: 'Romania', name, admin1Code: '13', regionDisplayName: 'Cluj', regionStatus: 'resolved', administrativeContext: 'Cluj', latitude: 0, longitude: 0, localityId: null, registeredActive: true, registrationState: 'registered', nextAction: '' })
  geo.browse.mockResolvedValue({ cities: [city('Turda', '2'), city('Cluj-Napoca', '1')], nextAfter: null })
  prizes.list.mockResolvedValue([]); prizes.scopeOptions.mockResolvedValue({ organizations: [] }); prizes.create.mockResolvedValue({})
  await render(<AdminRewardInventoryPage />)
  await act(async () => button('+ Add prize').click())
  const pick = async (label: string, v: string) => act(async () => {
    const el = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const options = (label: string) => [...container.querySelectorAll<HTMLOptionElement>(`select[aria-label="${label}"] option`)].map(o => o.textContent)
  await pick('Pool', 'dedicated')
  expect(container.querySelector<HTMLSelectElement>('select[aria-label="Prize county or region"]')!.disabled).toBe(true)
  expect(options('Prize country')).toEqual(['Any country', 'Romania', 'France'])
  await pick('Prize country', 'Romania')
  expect(geo.regions).toHaveBeenCalledWith('RO', undefined)
  expect(options('Prize county or region')).toEqual(['Any county', 'Bucharest', 'Cluj'])
  await pick('Prize county or region', 'Cluj')
  expect(geo.browse).toHaveBeenCalledWith('RO', '13', undefined)
  expect(options('Prize city')).toEqual(['Any city', 'Cluj-Napoca', 'Turda'])
  await pick('Prize city', 'Cluj-Napoca')
  const name = container.querySelector<HTMLInputElement>('input[placeholder="e.g. iPad, Opera tickets"]')!
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Opera tickets'); name.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => button('Create prize').click())
  expect(prizes.create).toHaveBeenCalledWith(expect.objectContaining({ pool: 'dedicated', scope: expect.objectContaining({ country: 'Romania', region: 'Cluj', city: 'Cluj-Napoca' }) }))
})
