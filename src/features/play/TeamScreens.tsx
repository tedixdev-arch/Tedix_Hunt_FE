import type { ReactNode } from 'react'
import type { PlayState, TeamStatus as Team } from '../../services/api/gameplay'
import { MathText } from '../creator/exercises/MathText'

const button = 'min-h-14 w-full rounded-xl bg-emerald-500 px-5 font-extrabold text-slate-950 disabled:bg-emerald-900/60 disabled:text-emerald-200/60'
const eyebrow = 'text-sm font-extrabold uppercase tracking-[0.12em] text-emerald-300'
const panel = 'rounded-3xl bg-gradient-to-tr from-[#0a1714] to-[#0f2f28] p-5 shadow-2xl'
const numbers = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
export const ownKey = (team: Team) => team.members.find(m => m.isYou)?.key ?? null
/** Short keys are shown large, like the letters they usually are; sentences stay readable. */
const size = (text: string, big: string, small: string) => text.length <= 16 ? big : small

/** Right after the Personal challenge: only this participant's own key. */
export function KeyEarned({ contribution, successText, points, onContinue }: { contribution: string; successText?: string; points?: number; onContinue: () => void }) {
  const row = (icon: string, title: string | null, text: string) => <li className="flex items-center gap-4 border-t border-white/15 py-3">
    <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-emerald-300 text-emerald-300">{icon}</span>
    <div>{title && <p className="text-sm font-extrabold uppercase tracking-wide text-emerald-300">{title}</p>}<p className="text-sm">{text}</p></div></li>
  return <section role="status" className={`${panel} my-auto flex flex-col gap-3`}>
    <p className={eyebrow}>Private challenge complete</p><h1 className="text-5xl font-light">Correct.</h1>
    {successText && <p className="text-slate-200"><MathText text={successText} /></p>}
    {!!points && <p className="font-bold text-amber-300">{points > 0 ? '+' : ''}{points}</p>}
    <div className="rounded-2xl border border-emerald-500/70 bg-white/5 px-4 py-8 text-center">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-200">You earned</p>
      <p className={`my-3 break-words font-extrabold text-emerald-300 ${size(contribution, 'text-6xl', 'text-2xl')}`}><MathText text={contribution} /></p>
      <p className="text-xs font-extrabold uppercase tracking-widest text-slate-300">Your team contribution</p></div>
    <ul>{row('+', 'Added to the team challenge', 'Your contribution is ready.')}
      {row('→', 'Next', 'Join your team to solve the challenge and unlock the next direction.')}
      {row('✓', null, 'Your teammates see your contribution, not your private challenge.')}</ul>
    <button className={button} type="button" onClick={onContinue} autoFocus>View team challenge</button>
  </section>
}

/** Shared progress. Other keys stay hidden here; the challenge opens only when every contribution is ready. */
export function TeamProgress({ team, onOpen }: { team: Team; onOpen: () => void }) {
  const own = ownKey(team), solving = team.waitingFor.length + team.openSlots
  const row = (key: string, name: string, status: string, done: boolean) => <li key={key} className="flex items-center justify-between gap-3 border-t border-white/10 py-2.5 first:border-t-0">
    <span className="min-w-0 truncate font-bold">{name}</span><span className={`shrink-0 text-sm font-extrabold ${done ? 'text-emerald-300' : 'text-amber-300'}`}>{status}</span></li>
  return <section aria-label="Team progress" className={`${panel} my-auto flex flex-col gap-4`}>
    <p className={eyebrow}>{team.name} / Shared progress</p>
    {own && <div className="rounded-r-xl border-l-4 border-emerald-400 bg-white/10 p-4">
      <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-200">Your view of the team signal</p>
      <p className={`my-2 break-words font-extrabold ${size(own, 'text-2xl tracking-[0.15em]', 'text-lg')}`}>Your key: <MathText text={own} /></p>
      <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Other discoveries stay hidden</p></div>}
    <ul className="rounded-2xl border border-white/20 bg-white/5 px-4 py-2">
      {team.members.map((m, i) => row(m.participantId ?? `virtual-${i}`, m.isYou ? 'You' : m.displayName, m.isYou ? 'Added'
        : m.status === 'ready' || m.status === 'completed' ? 'Ready' : m.status === 'on_the_way' ? 'On the way' : 'Solving privately', m.status === 'ready' || m.status === 'completed'))}
      {Array.from({ length: team.openSlots }, (_, i) => row(`open-${i}`, 'Teammate', 'Solving privately', false))}</ul>
    <p role="status" className={`py-3 text-center text-lg font-extrabold ${team.ready ? 'text-emerald-300' : 'text-amber-300'}`}>
      {team.ready ? 'All contributions are ready.' : solving === 1 ? 'One teammate is still solving.' : `${numbers[solving] ?? solving} teammates are still solving.`}</p>
    <button className={button} type="button" disabled={!team.ready} onClick={onOpen}>Open team challenge</button>
  </section>
}

/** The Team challenge with every member's key by owner; any member submits for the whole Team. */
export function TeamSolve({ state, children, feedback, busy, canSubmit, onSubmit }: { state: PlayState; children: ReactNode; feedback: string; busy: boolean; canSubmit: boolean; onSubmit: () => void }) {
  const current = state.current!, total = state.checkpoints.length
  return <section className={`${panel} flex flex-1 flex-col`}>
    <div className="flex items-center gap-3 text-sm font-bold text-slate-300"><span className="shrink-0">Team challenge · {current.ordinal} of {total}</span>
      <div className="h-2 flex-1 rounded-full bg-white/10"><div className="h-2 rounded-full bg-emerald-400" style={{ width: `${(current.ordinal / Math.max(1, total)) * 100}%` }} /></div></div>
    <div className="mt-4 flex items-center justify-between"><span className="font-extrabold tracking-widest text-emerald-300">TEDIXHUNT</span><span className="text-sm font-bold text-slate-400">Team solve</span></div>
    <div className="my-auto grid gap-4 py-6">
      <p className="text-center text-sm font-bold uppercase tracking-[0.15em] text-emerald-300">Shared · Solve together</p>
      <ul aria-label="Team keys" className="grid grid-cols-2 gap-2">{state.team!.members.filter(m => m.key).map((m, i) =>
        <li key={m.participantId ?? `virtual-${i}`} className={`min-w-0 break-words rounded-xl border p-3 text-sm font-bold ${m.isYou ? 'border-emerald-400 bg-emerald-400/15 text-emerald-200' : 'border-white/20 bg-white/5 text-slate-100'}`}>{m.isYou ? 'You' : m.displayName}: <MathText text={m.key!} /></li>)}</ul>
      <div>{children}</div>
      {feedback && <p role="alert" className="font-semibold text-amber-200">{feedback}</p>}
    </div>
    <button className={button} type="button" disabled={busy || !canSubmit} onClick={onSubmit}>{busy ? 'Checking…' : 'Verify team answer'}</button>
  </section>
}

/** Shown to every member once the Team answer is accepted, whoever submitted it. */
export function TeamAnswered({ answer, submittedBy, text, points, finished, onContinue }: { answer: string; submittedBy?: string | null; text?: string | null; points?: number; finished: boolean; onContinue: () => void }) {
  return <section role="status" className={`${panel} my-auto flex flex-col items-center gap-4 text-center`}>
    <span aria-hidden="true" className="grid h-24 w-24 place-items-center rounded-full border border-emerald-300 text-5xl text-emerald-300">✓</span>
    <p className={eyebrow}>{finished ? 'Mission complete' : 'Access complete'}</p>
    <div className="w-full max-w-xs border border-emerald-300 bg-white/5 px-4 py-3"><p className="text-xs font-extrabold uppercase tracking-widest text-emerald-200">Team answer</p>
      <p className={`break-words font-extrabold text-emerald-300 ${size(answer, 'text-4xl uppercase', 'text-xl')}`}>{answer}</p></div>
    {!!points && <p className="text-xl font-extrabold tracking-widest text-amber-300">{points > 0 ? '+' : ''}{points}</p>}
    {submittedBy && <p className="text-sm text-slate-300">Submitted by {submittedBy}</p>}
    {text && <p className="text-slate-100"><MathText text={text} /></p>}
    <button className={button} type="button" onClick={onContinue} autoFocus>{finished ? 'See your results' : 'Show next route'}</button>
  </section>
}
