import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { AdminShell } from './AdminConsole'
import { PrizeScopeGeography } from '../features/prizes/PrizeScopeGeography'
import {
  claimStatusLabels, logisticsLabels, prizeError, prizesApi,
  type AdminPrizeAward, type Prize, type PrizeInput, type PrizePool, type SpecialAwardType,
} from '../services/api'

const field = 'mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal'
const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm'
const primary = 'min-h-11 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-slate-950 disabled:opacity-50'
const secondary = 'min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold disabled:opacity-50'
const statusTone: Record<Prize['status'], string> = {
  active: 'bg-emerald-100 text-emerald-800', locked: 'bg-amber-100 text-amber-900', blocked: 'bg-rose-100 text-rose-800',
}

export const scopeSummary = (prize: Pick<Prize, 'pool' | 'scope'>) => prize.pool === 'general' ? 'Everywhere'
  : [prize.scope.country, prize.scope.region, prize.scope.city, prize.scope.organizationName, prize.scope.huntName && `Hunt: ${prize.scope.huntName}`]
    .filter(Boolean).join(' · ') || 'Scoped'

type Draft = { pool: PrizePool; name: string; description: string; kind: 'physical' | 'virtual'; quantityTotal: string; country: string; region: string; city: string; organizationId: string }
const emptyDraft: Draft = { pool: 'general', name: '', description: '', kind: 'physical', quantityTotal: '1', country: '', region: '', city: '', organizationId: '' }
const toDraft = (p: Prize): Draft => ({ pool: p.pool, name: p.name, description: p.description ?? '', kind: p.kind, quantityTotal: String(p.quantityTotal),
  country: p.scope.country ?? '', region: p.scope.region ?? '', city: p.scope.city ?? '', organizationId: p.scope.organizationId ?? '' })
const toInput = (d: Draft): PrizeInput => ({ pool: d.pool, name: d.name.trim(), description: d.description.trim() || null, kind: d.kind,
  quantityTotal: Number(d.quantityTotal), scope: d.pool === 'general' ? undefined : { country: d.country.trim() || null, region: d.region.trim() || null,
    city: d.city.trim() || null, organizationId: d.organizationId || null } })

/** Create or edit form shared by Admin and the Organizer's inline Dedicated prize form. */
export function PrizeForm({ initial, organizations, allowGeneral, editing, onSubmit, onCancel }: {
  initial?: Draft; organizations: { id: string; name: string }[]; allowGeneral: boolean; editing?: boolean
  onSubmit: (input: PrizeInput) => Promise<void>; onCancel: () => void
}) {
  const [draft, setDraft] = useState<Draft>(initial ?? { ...emptyDraft, pool: allowGeneral ? 'general' : 'dedicated' })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const set = (change: Partial<Draft>) => setDraft(current => ({ ...current, ...change }))
  const dedicated = draft.pool === 'dedicated'
  const scoped = [draft.country, draft.region, draft.city, draft.organizationId].some(v => v.trim())
  const valid = draft.name.trim() && Number.isInteger(Number(draft.quantityTotal)) && Number(draft.quantityTotal) >= 1 && (!dedicated || scoped || !allowGeneral)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!valid) return
    setBusy(true); setError('')
    try {
      const input = toInput(draft)
      await onSubmit(editing ? { ...input, pool: undefined, scope: input.scope } : input)
    } catch (e) { setError(prizeError(e)) } finally { setBusy(false) }
  }
  return <form className="mt-4 grid gap-4 rounded-xl border-2 border-emerald-300 bg-slate-50 p-4 sm:grid-cols-2" onSubmit={submit}>
    {allowGeneral && !editing && <label className="text-sm font-bold">Pool<select aria-label="Pool" className={field} value={draft.pool} onChange={e => set({ pool: e.target.value as PrizePool })}>
      <option value="general">General pool (all eligible Organizers)</option><option value="dedicated">Dedicated pool (limited scope)</option></select></label>}
    <label className="text-sm font-bold">Prize name<input className={field} value={draft.name} maxLength={120} onChange={e => set({ name: e.target.value })} placeholder="e.g. iPad, Opera tickets" /></label>
    <label className="text-sm font-bold">Type<select className={field} value={draft.kind} onChange={e => set({ kind: e.target.value as Draft['kind'] })}><option value="physical">Physical</option><option value="virtual">Virtual</option></select></label>
    <label className="text-sm font-bold">Units in stock<input className={field} type="number" min="1" step="1" value={draft.quantityTotal} onChange={e => set({ quantityTotal: e.target.value })} /></label>
    <label className="text-sm font-bold sm:col-span-2">Description<input className={field} value={draft.description} maxLength={500} onChange={e => set({ description: e.target.value })} placeholder="What the winner receives" /></label>
    {dedicated && <fieldset className="grid gap-4 sm:col-span-2 sm:grid-cols-2"><legend className="text-sm font-bold">Scope · the prize is usable only inside every field you fill</legend>
      <PrizeScopeGeography value={{ country: draft.country, region: draft.region, city: draft.city }} onChange={place => set(place)} selectClassName={`${field} disabled:bg-slate-100 disabled:text-slate-400`} />
      <label className="text-xs font-semibold text-slate-600">School or organization<select className={field} value={draft.organizationId} onChange={e => set({ organizationId: e.target.value })}>
        <option value="">{allowGeneral ? 'Any organization' : 'My organization'}</option>{organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
    </fieldset>}
    {error && <p role="alert" className="text-sm font-semibold text-rose-700 sm:col-span-2">{error}</p>}
    {dedicated && allowGeneral && !scoped && <p className="text-xs font-semibold text-amber-800 sm:col-span-2">Add at least one scope for a Dedicated prize.</p>}
    <div className="flex gap-3 sm:col-span-2"><button className={primary} disabled={!valid || busy} type="submit">{busy ? 'Saving…' : editing ? 'Save prize' : 'Create prize'}</button>
      <button className={secondary} type="button" onClick={onCancel}>Cancel</button></div>
  </form>
}

function Inventory() {
  const [prizes, setPrizes] = useState<Prize[] | null>(null)
  const [organizations, setOrganizations] = useState<{ id: string; name: string }[]>([])
  const [filter, setFilter] = useState<'' | PrizePool>('')
  const [creating, setCreating] = useState(false), [editing, setEditing] = useState<string | null>(null)
  const [blocking, setBlocking] = useState<string | null>(null), [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try { const [list, options] = await Promise.all([prizesApi.list(filter ? { pool: filter } : {}), prizesApi.scopeOptions()]); setPrizes(list); setOrganizations(options.organizations) }
    catch (e) { setError(prizeError(e)) }
  }, [filter])
  useEffect(() => { void load() }, [load])
  const act = async (work: () => Promise<unknown>) => { setError(''); try { await work(); await load() } catch (e) { setError(prizeError(e)) } }
  return <section className={card}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-xl font-bold">Prize inventory</h3>
      <p className="mt-1 text-sm text-slate-500">General pool prizes are reusable by every eligible Organizer. Dedicated prizes stay inside their scope.</p></div>
      <div className="flex flex-wrap gap-2"><select aria-label="Filter by pool" className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm" value={filter} onChange={e => setFilter(e.target.value as '' | PrizePool)}>
        <option value="">All pools</option><option value="general">General pool</option><option value="dedicated">Dedicated pool</option></select>
        <button className={primary} type="button" disabled={creating} onClick={() => { setCreating(true); setEditing(null) }}>+ Add prize</button></div></div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
    {creating && <PrizeForm organizations={organizations} allowGeneral onCancel={() => setCreating(false)} onSubmit={async input => { await prizesApi.create(input); setCreating(false); await load() }} />}
    {!prizes ? <p role="status" className="mt-5 text-sm text-slate-500">Loading prizes…</p> : prizes.length === 0 ? <p className="mt-5 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No prizes yet.</p> :
      <ul className="mt-5 space-y-3">{prizes.map(prize => <li key={prize.id} className="rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{prize.pool === 'general' ? 'General pool' : 'Dedicated pool'} · {prize.kind}</p>
          <h4 className="mt-1 font-bold">{prize.name} <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${statusTone[prize.status]}`}>{prize.status}</span></h4>
          {prize.description && <p className="mt-1 text-sm text-slate-600">{prize.description}</p>}
          <p className="mt-1 text-xs text-slate-500">Scope: {scopeSummary(prize)}{prize.ownerOrganizationName ? ` · Owner: ${prize.ownerOrganizationName}` : ''}</p>
          {prize.statusReason && <p className="mt-1 text-xs font-semibold text-rose-700">Reason: {prize.statusReason}</p>}</div>
          <div className="text-right text-sm"><p className="font-bold">{prize.quantityAvailable} of {prize.quantityTotal} available</p><p className="text-xs text-slate-500">{prize.quantityUsed} reserved or awarded</p></div></div>
        <div className="mt-3 flex flex-wrap gap-3 text-sm font-bold">
          <button type="button" className="text-emerald-800" onClick={() => { setEditing(prize.id); setCreating(false) }}>Edit</button>
          {prize.status === 'active' && <button type="button" className="text-amber-800" onClick={() => void act(() => prizesApi.setStatus(prize.id, 'lock'))}>Lock</button>}
          {prize.status === 'locked' && <button type="button" className="text-emerald-800" onClick={() => void act(() => prizesApi.setStatus(prize.id, 'unlock'))}>Unlock</button>}
          {prize.status !== 'blocked' && <button type="button" className="text-rose-700" onClick={() => { setBlocking(prize.id); setReason('') }}>Block</button>}
          {prize.status === 'blocked' && <button type="button" className="text-emerald-800" onClick={() => void act(() => prizesApi.setStatus(prize.id, 'unblock'))}>Unblock</button>}</div>
        {blocking === prize.id && <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-rose-50 p-3"><label className="min-w-0 flex-1 text-xs font-semibold text-rose-900">Why is this prize inappropriate?
          <input className={field} value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></label>
          <button className="min-h-11 rounded-xl bg-rose-600 px-4 text-sm font-bold text-white disabled:opacity-50" type="button" disabled={!reason.trim()}
            onClick={() => void act(async () => { await prizesApi.setStatus(prize.id, 'block', reason.trim()); setBlocking(null) })}>Block prize</button>
          <button className={secondary} type="button" onClick={() => setBlocking(null)}>Cancel</button></div>}
        {editing === prize.id && <PrizeForm initial={toDraft(prize)} editing organizations={organizations} allowGeneral onCancel={() => setEditing(null)}
          onSubmit={async input => { await prizesApi.update(prize.id, { name: input.name, description: input.description, kind: input.kind, quantityTotal: input.quantityTotal,
            ...(prize.quantityUsed === 0 && prize.pool === 'dedicated' ? { scope: input.scope } : {}) }); setEditing(null); await load() }} />}
      </li>)}</ul>}
  </section>
}

type TypeDraft = { key: string; name: string; description: string; scope: 'team' | 'personal'; metric: 'team_accuracy' | 'personal_accuracy'; rule: string; eligibility: string; minAttempts: string }
function SpecialAwardTypes() {
  const [types, setTypes] = useState<SpecialAwardType[] | null>(null), [error, setError] = useState('')
  const [draft, setDraft] = useState<TypeDraft | null>(null)
  const load = useCallback(async () => { try { setTypes(await prizesApi.specialAwardTypes()) } catch (e) { setError(prizeError(e)) } }, [])
  useEffect(() => { void load() }, [load])
  const act = async (work: () => Promise<unknown>) => { setError(''); try { await work(); await load() } catch (e) { setError(prizeError(e)) } }
  const valid = draft && /^[a-z0-9][a-z0-9-]{1,59}$/.test(draft.key) && draft.name.trim() && Number(draft.minAttempts) >= 1
  return <section className={card}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-xl font-bold">Special Award types</h3>
      <p className="mt-1 text-sm text-slate-500">Only Admin defines these. Organizers choose from the active ones; winners are computed from saved challenge results.</p></div>
      <button className={primary} type="button" disabled={!!draft} onClick={() => setDraft({ key: '', name: '', description: '', scope: 'team', metric: 'team_accuracy', rule: '', eligibility: '', minAttempts: '1' })}>+ Add type</button></div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
    {draft && <div className="mt-4 grid gap-4 rounded-xl border-2 border-emerald-300 bg-slate-50 p-4 sm:grid-cols-2">
      <label className="text-sm font-bold">Key<input className={field} value={draft.key} onChange={e => setDraft({ ...draft, key: e.target.value.toLowerCase() })} placeholder="sharp-team" /></label>
      <label className="text-sm font-bold">Name<input className={field} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
      <label className="text-sm font-bold">Winner<select className={field} value={draft.scope} onChange={e => setDraft({ ...draft, scope: e.target.value as TypeDraft['scope'] })}><option value="team">Team</option><option value="personal">Personal</option></select></label>
      <label className="text-sm font-bold">Metric<select className={field} value={draft.metric} onChange={e => setDraft({ ...draft, metric: e.target.value as TypeDraft['metric'] })}><option value="team_accuracy">Team Challenge accuracy</option><option value="personal_accuracy">Personal Challenge accuracy</option></select></label>
      <label className="text-sm font-bold">Minimum submitted answers<input className={field} type="number" min="1" value={draft.minAttempts} onChange={e => setDraft({ ...draft, minAttempts: e.target.value })} /></label>
      <label className="text-sm font-bold">Winning rule<input className={field} value={draft.rule} onChange={e => setDraft({ ...draft, rule: e.target.value })} /></label>
      <label className="text-sm font-bold sm:col-span-2">Description<input className={field} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label>
      <div className="flex gap-3 sm:col-span-2"><button className={primary} disabled={!valid} type="button" onClick={() => void act(async () => {
        await prizesApi.createSpecialAwardType({ ...draft, name: draft.name.trim(), minAttempts: Number(draft.minAttempts) }); setDraft(null) })}>Create type</button>
        <button className={secondary} type="button" onClick={() => setDraft(null)}>Cancel</button></div></div>}
    {!types ? <p role="status" className="mt-5 text-sm text-slate-500">Loading…</p> : <ul className="mt-5 grid gap-3 md:grid-cols-2">{types.map(type => <li key={type.key} className="rounded-xl border border-slate-200 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{type.scope} · {type.metric ? type.metric.replace('_', ' ') : 'no metric yet'}</p>
      <h4 className="mt-1 font-bold">{type.name} {!type.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">retired</span>}</h4>
      <p className="mt-1 text-sm text-slate-600">{type.rule}</p><p className="mt-1 text-xs text-slate-500">At least {type.minAttempts} submitted answer(s)</p>
      <button type="button" className="mt-3 text-sm font-bold text-emerald-800 disabled:opacity-40" disabled={!type.active && !type.metric}
        onClick={() => void act(() => prizesApi.updateSpecialAwardType(type.key, { active: !type.active }))}>{type.active ? 'Retire' : 'Activate'}</button></li>)}</ul>}
  </section>
}

function Allocations() {
  const [awards, setAwards] = useState<AdminPrizeAward[] | null>(null), [error, setError] = useState('')
  useEffect(() => { prizesApi.adminAwards().then(setAwards).catch(e => setError(prizeError(e))) }, [])
  return <section className={card}><h3 className="text-xl font-bold">Allocations and winners</h3>
    <p className="mt-1 text-sm text-slate-500">Saved when each Hunt closed. Unfilled or withheld awards kept their prize in stock.</p>
    {error && <p role="alert" className="mt-4 text-sm font-semibold text-rose-700">{error}</p>}
    {!awards ? <p role="status" className="mt-5 text-sm text-slate-500">Loading…</p> : awards.length === 0 ? <p className="mt-5 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No Hunt has closed with prizes yet.</p> :
      <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="text-xs uppercase text-slate-500"><tr>
        <th className="py-2">Hunt</th><th>Award</th><th>Prize</th><th>Winner</th><th>Logistics</th><th>Claim</th></tr></thead>
        <tbody>{awards.map(a => <tr key={a.id} className="border-t border-slate-100 align-top"><td className="py-2 font-semibold">{a.huntName}</td><td>{a.awardName}</td>
          <td>{a.prizeName ?? '—'}{a.unitsTotal > 0 ? ` · ${a.unitsTotal} unit(s)` : ''}</td>
          <td>{a.status === 'awarded' ? `${a.winnerName} (#${a.winnerRank}, ${a.winnerScore} pts${a.accuracy != null ? `, ${Math.round(a.accuracy * 100)}%` : ''})` : <span className="text-amber-800">{a.status}: {a.statusReason?.replaceAll('_', ' ')}</span>}</td>
          <td>{a.logisticsMethod ? logisticsLabels[a.logisticsMethod] : '—'}</td><td>{a.status === 'awarded' ? claimStatusLabels[a.claimStatus] : '—'}</td></tr>)}</tbody></table></div>}
  </section>
}

export function AdminRewardInventoryPage() {
  const [tab, setTab] = useState<'inventory' | 'types' | 'allocations'>('inventory')
  return <AdminShell active="rewards"><div className="mt-6"><h2 className="text-3xl font-bold">Prizes</h2>
    <p className="mt-2 max-w-2xl text-slate-600">Manage the prize inventory, the Special Award types Organizers can use, and the prizes awarded when Hunts close.</p></div>
    <div role="tablist" className="mt-6 flex flex-wrap gap-2">{([['inventory', 'Inventory'], ['types', 'Special Award types'], ['allocations', 'Allocations & winners']] as const).map(([id, label]) =>
      <button key={id} role="tab" aria-selected={tab === id} type="button" onClick={() => setTab(id)} className={`min-h-11 rounded-xl px-4 text-sm font-bold ${tab === id ? 'bg-slate-950 text-white' : 'border border-slate-300 bg-white'}`}>{label}</button>)}</div>
    <div className="mt-5">{tab === 'inventory' ? <Inventory /> : tab === 'types' ? <SpecialAwardTypes /> : <Allocations />}</div>
  </AdminShell>
}
