import { useCallback, useEffect, useRef, useState } from 'react'
import { claimStatusLabels, logisticsLabels, prizesApi, type CeremonyStep, type ClaimStatus, type HuntResults, type ResultAward } from '../../services/api/prizes'

type Ready = Extract<HuntResults, { ready: true }>
export type CeremonyPhase = 'locked' | 'countdown' | 'reveal' | 'final'
export interface CeremonyView { phase: CeremonyPhase; countdown: number; revealed: CeremonyStep[]; latest: CeremonyStep | null }

/**
 * What the ceremony shows `elapsed` seconds after its server-set start. Pure, so every viewer (and a
 * refresh) lands on the same frame: the schedule and start time come from the saved results.
 */
export function ceremonyView(steps: CeremonyStep[], finalAt: number, elapsed: number): CeremonyView {
  const revealed = steps.filter(s => (s.type === 'place' || s.type === 'special') && s.at <= elapsed)
  const latest = revealed.at(-1) ?? null
  if (elapsed >= finalAt) return { phase: 'final', countdown: 0, revealed, latest }
  if (elapsed < 5) return { phase: 'locked', countdown: 5, revealed, latest }
  if (elapsed < 10) return { phase: 'countdown', countdown: Math.max(1, Math.ceil(10 - elapsed)), revealed, latest }
  return { phase: 'reveal', countdown: 0, revealed, latest }
}

/** Server clock offset: the countdown and ceremony run on server time, not the device clock. */
export function serverOffset(serverNow: string, receivedAt = Date.now()) {
  const server = Date.parse(serverNow)
  return Number.isFinite(server) ? server - receivedAt : 0
}

function useNow(offset: number, active: boolean) {
  const [now, setNow] = useState(() => Date.now() + offset)
  useEffect(() => {
    setNow(Date.now() + offset)
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now() + offset), 250)
    return () => window.clearInterval(timer)
  }, [offset, active])
  return now
}

/** Loads results; polls until the Hunt is closed and ranked. */
export function useHuntResults(huntId: string, enabled = true) {
  const [results, setResults] = useState<HuntResults | null>(null)
  const [offset, setOffset] = useState(0)
  const [failed, setFailed] = useState(false)
  const readyRef = useRef(false)
  const load = useCallback(async () => {
    try {
      const next = await prizesApi.results(huntId)
      setOffset(serverOffset(next.serverNow)); setResults(next); setFailed(false); readyRef.current = next.ready
    } catch { setFailed(true) }
  }, [huntId])
  useEffect(() => {
    if (!enabled) return
    void load()
    const timer = window.setInterval(() => { if (!readyRef.current) void load() }, 5000)
    return () => window.clearInterval(timer)
  }, [load, enabled])
  return { results, offset, failed, reload: load, setResults }
}

const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`
}
const percent = (value: number | null) => value == null ? '' : `${Math.round(value * 100)}% accuracy`
export const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13
  return `${n}${teen ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}
const card = 'rounded-2xl border border-white/10 bg-white/5 p-4'

/** Participant countdown while the Hunt is still open; the ceremony once results are locked. */
export function HuntResultsView({ huntId, finished }: { huntId: string; finished: boolean }) {
  const { results, offset, failed } = useHuntResults(huntId)
  const now = useNow(offset, true)
  if (!results) return failed ? <p className={card} role="alert">Results are not available yet. This screen keeps checking.</p> : <p role="status" className="text-slate-300">Checking results…</p>
  if (!results.ready && results.huntStatus === 'cancelled') return <p className={card} role="status">This Hunt was cancelled, so no winners will be announced.</p>
  if (!results.ready) {
    const left = results.closesAt ? Date.parse(results.closesAt) - now : null
    return <section className={`${card} text-center`} aria-live="polite">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">{finished ? 'Waiting for the other teams' : 'Hunt in progress'}</p>
      {left != null && left > 0
        ? <><p className="mt-2 font-mono text-5xl font-extrabold tabular-nums" role="timer" aria-label={`Results in ${clock(left)}`}>{clock(left)}</p><p className="mt-2 text-slate-300">Scores lock when the Hunt ends. Then the winners are revealed here.</p></>
        : <p className="mt-2 text-slate-300">The Hunt is ending. The Organizer is locking the scores.</p>}
    </section>
  }
  return <Ceremony results={results} now={now} />
}

export function Ceremony({ results, now }: { results: Ready; now: number }) {
  const [replayFrom, setReplayFrom] = useState<number | null>(null)
  const start = replayFrom ?? Date.parse(results.ceremonyStartsAt)
  const view = ceremonyView(results.ceremony.steps, results.ceremony.finalAt, (now - start) / 1000)
  const entry = (rank?: number) => results.entries.find(e => e.rank === rank)
  const award = (id?: string) => results.awards.find(a => a.id === id)
  if (view.phase === 'final') return <FinalResults results={results} onReplay={() => setReplayFrom(now)} />
  return <section className="flex flex-1 flex-col items-center justify-center gap-5 text-center" aria-live="polite">
    <p className="text-xs font-bold uppercase tracking-[0.25em] text-emerald-300">Winner reveal</p>
    {view.phase === 'locked' && <><p className="text-6xl" aria-hidden="true">🔒</p><p className="text-3xl font-extrabold">Scores are locked</p><p className="text-slate-300">No more answers count. Get ready…</p></>}
    {view.phase === 'countdown' && <p className="font-mono text-8xl font-extrabold text-emerald-300" role="timer">{view.countdown}</p>}
    {view.phase === 'reveal' && view.latest && (view.latest.type === 'place'
      ? <RevealCard key={`p${view.latest.rank}`} title={`${ordinal(view.latest.rank!)} place`} name={entry(view.latest.rank)?.displayName ?? '—'}
          detail={`${entry(view.latest.rank)?.score ?? 0} points`} prize={entry(view.latest.rank)?.placePrize ?? null} you={!!entry(view.latest.rank)?.isYou} big={view.latest.rank! <= 3} />
      : <RevealCard key={`s${view.latest.awardId}`} title={award(view.latest.awardId)?.awardName ?? 'Special Award'} name={award(view.latest.awardId)?.winnerName ?? 'No eligible winner'}
          detail={percent(award(view.latest.awardId)?.accuracy ?? null)} prize={award(view.latest.awardId)?.prizeName ?? null} you={!!award(view.latest.awardId)?.isYou} big />)}
    {view.revealed.length > 1 && <ol className="w-full max-w-sm space-y-1 text-left text-sm text-slate-300">{view.revealed.slice(0, -1).reverse().slice(0, 4).map(s => <li key={s.type + (s.rank ?? s.awardId)} className="flex justify-between gap-3 rounded-lg bg-white/5 px-3 py-2">
      <span>{s.type === 'place' ? ordinal(s.rank!) : award(s.awardId)?.awardName}</span><span className="truncate font-bold text-white">{s.type === 'place' ? entry(s.rank)?.displayName : award(s.awardId)?.winnerName ?? '—'}</span></li>)}</ol>}
  </section>
}

function RevealCard({ title, name, detail, prize, you, big }: { title: string; name: string; detail: string; prize: string | null; you: boolean; big: boolean }) {
  return <div className={`w-full max-w-sm rounded-3xl border p-6 motion-safe:animate-[pulse_1s_ease-out_1] ${you ? 'border-emerald-300 bg-emerald-400/15' : 'border-white/15 bg-white/5'}`} role="status">
    <p className="text-sm font-bold uppercase tracking-[0.2em] text-slate-300">{title}</p>
    <p className={`mt-2 font-extrabold ${big ? 'text-4xl' : 'text-3xl'}`}>{name}{you && <span className="ml-2 align-middle text-base text-emerald-300">You!</span>}</p>
    {detail && <p className="mt-1 text-lg text-slate-200">{detail}</p>}
    {prize && <p className="mt-3 rounded-xl bg-amber-300/15 px-3 py-2 font-bold text-amber-200">🎁 {prize}</p>}
  </div>
}

export function FinalResults({ results, onReplay }: { results: Ready; onReplay?: () => void }) {
  const specials = results.awards.filter(a => a.awardType === 'special')
  return <section className="flex flex-1 flex-col gap-4">
    <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-300">Final results</p>
    <h1 className="text-3xl font-extrabold">{results.huntName}</h1>
    {results.myAwards.length > 0 && <div className="rounded-2xl border border-emerald-300/50 bg-emerald-400/10 p-4"><h2 className="text-lg font-extrabold">Your prizes</h2>
      <ul className="mt-2 space-y-3">{results.myAwards.map(a => <MyAward key={a.id} award={a} />)}</ul></div>}
    <ol className="grid gap-2" aria-label="Final leaderboard">{results.entries.map(e => <li key={e.competitorId} className={`${card} flex items-center gap-3 ${e.isYou ? 'border-emerald-300/60' : ''}`}>
      <span className="w-10 text-2xl font-extrabold text-emerald-300">{e.rank}</span>
      <span className="min-w-0 flex-1"><span className="block truncate font-bold">{e.displayName}{e.isYou && ' (you)'}</span>
        {e.members.length > 0 && <span className="block truncate text-xs text-slate-400">{e.members.join(', ')}</span>}
        {e.placePrize && <span className="block text-sm text-amber-200">🎁 {e.placePrize}</span>}</span>
      <span className="font-bold tabular-nums">{e.score}</span></li>)}</ol>
    {specials.length > 0 && <><h2 className="mt-2 text-lg font-extrabold">Special Awards</h2><ul className="grid gap-2">{specials.map(a => <li key={a.id} className={card}>
      <p className="text-xs uppercase tracking-wider text-slate-400">{a.awardName}</p><p className="font-bold">{a.winnerName ?? 'No eligible winner'}{a.isYou && ' (you)'}</p>
      <p className="text-sm text-slate-300">{[percent(a.accuracy), a.prizeName && `🎁 ${a.prizeName}`].filter(Boolean).join(' · ')}</p></li>)}</ul></>}
    {onReplay && <button type="button" className="min-h-12 rounded-xl border border-white/20 px-4 font-bold" onClick={onReplay}>Replay the reveal</button>}
  </section>
}

function MyAward({ award }: { award: ResultAward }) {
  return <li>
    <p className="font-bold">{award.prizeName ?? award.awardName}<span className="font-normal text-slate-300"> · {award.awardType === 'place' ? `${ordinal(award.place ?? 0)} place` : award.awardName}</span></p>
    {award.unitsPerRecipient > 1 && <p className="text-sm text-slate-300">{award.unitsPerRecipient} × {award.distribution === 'per_member' ? 'per team member' : 'for the team'}</p>}
    {award.distribution === 'per_member' && award.unitsPerRecipient === 1 && <p className="text-sm text-slate-300">One for each team member</p>}
    {award.logisticsMethod && <p className="mt-1 text-sm"><strong>{logisticsLabels[award.logisticsMethod]}</strong>{award.logisticsInstructions ? `: ${award.logisticsInstructions}` : ''}</p>}
    {award.claimStatus && <p className="text-sm text-emerald-200">Status: {claimStatusLabels[award.claimStatus]}</p>}
  </li>
}

const claimOptions = Object.keys(claimStatusLabels) as ClaimStatus[]
const statusNote: Record<string, string> = { unfilled: 'No eligible winner', withheld: 'Withheld' }

/** Organizer/Admin: close prompt when everyone has finished, then awards with hand-over tracking. */
export function OrganizerResultsPanel({ huntId, huntStatus, busy, onClose }: { huntId: string; huntStatus: string; busy: boolean; onClose: () => void }) {
  const live = huntStatus === 'active' || huntStatus === 'paused' || huntStatus === 'finished'
  const { results, reload, setResults } = useHuntResults(huntId, live)
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (live) void reload() }, [huntStatus, live, reload])
  if (!live || !results) return null
  async function claim(award: ResultAward, status: ClaimStatus) {
    setSaving(award.id); setError('')
    try {
      await prizesApi.setClaimStatus(huntId, award.id, status)
      setResults(r => r && r.ready ? { ...r, awards: r.awards.map(a => a.id === award.id ? { ...a, claimStatus: status } : a) } : r)
    } catch { setError("That didn't save. Please try again.") }
    finally { setSaving('') }
  }
  const box = 'mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm'
  if (!results.ready) {
    return results.allFinished && huntStatus !== 'finished' ? <section className={`${box} border-emerald-300 bg-emerald-50`} aria-label="Results">
      <h2 className="text-xl font-bold">Everyone has finished</h2>
      <p className="mt-1 text-slate-700">End the Hunt now to lock the scores, allocate the prizes and start the winner reveal for all participants.</p>
      <button type="button" disabled={busy} onClick={onClose} className="mt-3 min-h-12 rounded-xl bg-emerald-600 px-5 font-bold text-white disabled:opacity-50">End Hunt and reveal winners</button>
    </section> : null
  }
  return <section className={box} aria-label="Results">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-xl font-bold">Results and prizes</h2>
      <p className="text-sm text-slate-500">Scores locked {new Date(results.lockedAt).toLocaleString()}</p></div>
    {error && <p className="mt-2 text-sm font-bold text-rose-700" role="alert">{error}</p>}
    {results.awards.length === 0 ? <p className="mt-3 text-slate-600">No prizes were configured for this Hunt.</p>
    : <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
      <thead className="text-xs uppercase tracking-wider text-slate-500"><tr><th className="py-2">Award</th><th>Winner</th><th>Prize</th><th>Hand-over</th><th>Status</th></tr></thead>
      <tbody>{results.awards.map(a => <tr key={a.id} className="border-t border-slate-100 align-top">
        <td className="py-2 font-bold">{a.awardType === 'place' ? `${ordinal(a.place ?? 0)} place` : a.awardName}</td>
        <td>{a.winnerName ?? <span className="text-slate-500">{statusNote[a.status ?? ''] ?? '—'}</span>}{a.recipients && a.recipients.length > 0 && <span className="block text-xs text-slate-500">{a.recipients.join(', ')}</span>}</td>
        <td>{a.prizeName ?? '—'}{(a.unitsTotal ?? 0) > 1 && <span className="block text-xs text-slate-500">{a.unitsTotal} units</span>}</td>
        <td>{a.logisticsMethod ? logisticsLabels[a.logisticsMethod] : '—'}{a.logisticsInstructions && <span className="block text-xs text-slate-500">{a.logisticsInstructions}</span>}</td>
        <td>{a.status === 'awarded' && a.claimStatus ? <select aria-label={`Hand-over status for ${a.awardName}`} className="min-h-10 rounded-lg border border-slate-300 px-2" disabled={saving === a.id}
          value={a.claimStatus} onChange={e => void claim(a, e.target.value as ClaimStatus)}>{claimOptions.map(c => <option key={c} value={c}>{claimStatusLabels[c]}</option>)}</select> : '—'}</td>
      </tr>)}</tbody></table></div>}
  </section>
}
