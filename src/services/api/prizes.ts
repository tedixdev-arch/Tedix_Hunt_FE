import { ApiError, apiClient, type ApiClient } from './client.ts';
import type { LogisticsMethod, PrizeDistribution } from './rewards.ts';

export type PrizePool = 'general' | 'dedicated';
export type PrizeStatus = 'active' | 'locked' | 'blocked';
export type ClaimStatus = 'pending' | 'ready' | 'handed_over' | 'delivered' | 'cancelled';
export interface PrizeScope {
  country: string | null; region: string | null; city: string | null
  organizationId: string | null; organizationName?: string | null; huntId: string | null; huntName?: string | null
}
export interface Prize {
  id: string; pool: PrizePool; name: string; description: string | null; kind: 'physical' | 'virtual'
  quantityTotal: number; quantityUsed: number; quantityAvailable: number
  scope: PrizeScope; ownerOrganizationId: string | null; ownerOrganizationName: string | null
  status: PrizeStatus; statusReason: string | null; canManage: boolean
}
export interface PrizeInput {
  pool?: PrizePool; name: string; description?: string | null; kind: 'physical' | 'virtual'; quantityTotal: number
  ownerOrganizationId?: string; scope?: Partial<Pick<PrizeScope, 'country' | 'region' | 'city' | 'organizationId' | 'huntId'>>
}
export interface SpecialAwardType {
  key: string; name: string; description: string; scope: 'team' | 'personal'; metric: 'team_accuracy' | 'personal_accuracy' | null
  rule: string; eligibility: string; minAttempts: number; active: boolean
}
export interface ResultAward {
  id: string; awardType: 'place' | 'special'; place: number | null; specialTypeKey: string | null; awardName: string
  prizeName: string | null; prizeDescription: string | null; prizeKind: 'physical' | 'virtual' | null
  distribution: PrizeDistribution; unitsPerRecipient: number; winnerName: string | null; winnerRank: number | null
  winnerScore: number | null; accuracy: number | null; isYou: boolean
  /** Staff and the winner's own awards only. */
  status?: 'awarded' | 'unfilled' | 'withheld'; statusReason?: string | null; unitsTotal?: number; recipients?: string[]
  logisticsMethod?: LogisticsMethod | null; logisticsInstructions?: string | null; claimStatus?: ClaimStatus
}
export interface ResultEntry {
  rank: number; competitorId: string; displayName: string; score: number; finishedAt: string | null
  members: string[]; isYou: boolean; placePrize: string | null
}
export interface CeremonyStep { at: number; type: 'intro' | 'countdown' | 'place' | 'special' | 'final'; rank?: number; awardId?: string }
interface ResultsBase { huntId: string; huntName: string; huntStatus: string; closesAt: string | null; serverNow: string }
export type HuntResults = (ResultsBase & { ready: false; allFinished?: boolean; canManage?: boolean }) | (ResultsBase & {
  ready: true; competitorKind: 'team' | 'participant'; closedReason: string; lockedAt: string; ceremonyStartsAt: string
  ceremony: { steps: CeremonyStep[]; finalAt: number }; entries: ResultEntry[]; awards: ResultAward[]; myAwards: ResultAward[]; canManage: boolean
})
export interface AdminPrizeAward {
  id: string; huntId: string; huntName: string; lockedAt: string; awardType: 'place' | 'special'; awardName: string; place: number | null
  prizeId: string | null; prizeName: string | null; status: string; statusReason: string | null; winnerName: string | null
  winnerRank: number | null; winnerScore: number | null; accuracy: number | null; distribution: PrizeDistribution; unitsTotal: number
  logisticsMethod: LogisticsMethod | null; claimStatus: ClaimStatus
}

const q = (params: Record<string, string | undefined>) => {
  const search = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString()
  return search ? `?${search}` : ''
}

export class PrizesApi {
  private readonly client: ApiClient
  constructor(client: ApiClient = apiClient) { this.client = client }
  list(filter: { huntId?: string; pool?: PrizePool; status?: PrizeStatus } = {}): Promise<Prize[]> { return this.client.get(`/api/prizes${q(filter)}`) }
  scopeOptions(): Promise<{ organizations: { id: string; name: string }[] }> { return this.client.get('/api/prizes/scope-options') }
  create(input: PrizeInput): Promise<Prize> { return this.client.post('/api/prizes', input) }
  update(id: string, input: Partial<PrizeInput>): Promise<Prize> { return this.client.patch(`/api/prizes/${encodeURIComponent(id)}`, input) }
  setStatus(id: string, action: 'lock' | 'unlock' | 'block' | 'unblock', reason?: string): Promise<Prize> {
    return this.client.post(`/api/prizes/${encodeURIComponent(id)}/status`, { action, reason })
  }
  specialAwardTypes(): Promise<SpecialAwardType[]> { return this.client.get('/api/admin/special-award-types') }
  createSpecialAwardType(input: Omit<SpecialAwardType, 'active'> & { active?: boolean }): Promise<SpecialAwardType> { return this.client.post('/api/admin/special-award-types', input) }
  updateSpecialAwardType(key: string, input: Partial<Omit<SpecialAwardType, 'key'>>): Promise<SpecialAwardType> {
    return this.client.patch(`/api/admin/special-award-types/${encodeURIComponent(key)}`, input)
  }
  adminAwards(filter: { huntId?: string; claimStatus?: ClaimStatus } = {}): Promise<AdminPrizeAward[]> { return this.client.get(`/api/admin/prize-awards${q(filter)}`) }
  results(huntId: string): Promise<HuntResults> { return this.client.get(`/api/hunts/${encodeURIComponent(huntId)}/results`) }
  setClaimStatus(huntId: string, awardId: string, claimStatus: ClaimStatus): Promise<{ id: string; claimStatus: ClaimStatus }> {
    return this.client.patch(`/api/hunts/${encodeURIComponent(huntId)}/results/awards/${encodeURIComponent(awardId)}`, { claimStatus })
  }
}
export const prizesApi = new PrizesApi()

export const claimStatusLabels: Record<ClaimStatus, string> = {
  pending: 'Pending', ready: 'Ready to collect', handed_over: 'Handed over', delivered: 'Delivered', cancelled: 'Cancelled',
}
export const logisticsLabels: Record<LogisticsMethod, string> = {
  pickup: 'Collect in person', organization_pickup: 'Collect from the school or organization', delivery: 'Direct delivery',
  digital: 'Digital voucher or reward', custom: 'Custom instructions',
}

export function prizeError(error: unknown): string {
  const code = error instanceof ApiError && error.details && typeof error.details === 'object' ? (error.details as { error?: string }).error : undefined
  const messages: Record<string, string> = {
    general_pool_admin_only: 'Only Admin can add prizes to the General pool.',
    forbidden_organization: 'Choose an organization you manage.',
    forbidden_scope: 'You can only limit prizes to your own organization and its Hunts.',
    dedicated_prize_needs_scope: 'A Dedicated prize needs at least one scope (county, city, organization or Hunt).',
    general_prize_has_no_scope: 'General pool prizes are available everywhere and have no scope.',
    quantity_below_committed: 'Stock cannot be lower than the units already reserved or awarded.',
    prize_in_use: 'The scope cannot change while Hunts use this prize.',
    prize_blocked: 'This prize was blocked by Admin.',
    invalid_prize_state: 'This prize is not in a state that allows that action.',
    award_type_exists: 'A Special Award type with this key already exists.',
    award_type_needs_metric: 'Choose a metric before activating this award type.',
  }
  if (code && messages[code]) return messages[code]
  if (error instanceof ApiError && error.status === 403) return "You don't have permission to do that."
  if (error instanceof ApiError && error.status === 400) return 'Check the details and try again.'
  return 'Something went wrong. Please try again.'
}
