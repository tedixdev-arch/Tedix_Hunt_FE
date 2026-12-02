import type { TeamStatus as Team } from '../../services/api/gameplay'
import { MathText } from '../creator/exercises/MathText'

const statusText: Record<Team['members'][number]['status'], string> = {
  on_the_way: 'On the way', working: 'Working on the personal challenge', ready: 'Ready', completed: 'Completed',
}

/** Shared Team progress. The server sends only your own key until every member is ready. */
export function TeamStatus({ team }: { team: Team }) {
  return <section aria-label="Team progress" className="rounded-2xl border border-white/10 bg-white/5 p-5">
    <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">{team.name}</h2>
      {team.hasTeamChallenge && <span className="text-sm text-slate-300">Team challenge: {team.completed ? 'completed' : team.ready ? 'ready to answer' : 'waiting'}</span>}</div>
    <ul className="mt-3 grid gap-2">{team.members.map((m, i) => <li key={m.participantId ?? `virtual-${i}`} className="rounded-xl bg-slate-950/60 px-3 py-2">
      <div className="flex items-center justify-between gap-3"><span className="min-w-0 truncate font-bold">{m.displayName}{m.isYou ? ' (you)' : ''}</span>
        {!m.virtual && <span className={`text-right text-sm ${m.personalCompleted || m.status === 'ready' ? 'text-emerald-300' : 'text-slate-300'}`}>{m.personalCompleted ? '✓ ' : ''}{statusText[m.status]}</span>}</div>
      {m.key && <p className="mt-1 text-emerald-200"><span className="text-sm text-slate-400">{m.isYou ? 'Your key' : 'Key'}: </span><span className="font-mono"><MathText text={m.key} /></span></p>}
    </li>)}</ul>
  </section>
}
