import { reconcileAllocationCheckpoint } from '../features/creator/content/templateAllocation'
import { NavigationPreview } from '../features/creator/NavigationPreview'
import { NavigationClueFields } from '../features/creator/NavigationClueFields'
import { templateCategories } from '../features/creator/content/classification'
import { pointsWithoutChallenge } from '../features/creator/challengeCoverage'
import { AgeRangeField, DurationField, ParticipantRangeField, TeamSizeField } from '../features/creator/TemplateDetailFields'
import { detailErrorText, formats as templateFormats, validateTemplateDetails } from '../features/creator/templateDetailRules'
import { completionAllowsSave, hasRequiredCompletion, requiredSetupIds, requiredFeatureIds, restoredCompletion, type SaveIntent } from '../features/creator/completion'
import { HuntSetup } from '../features/creator/HuntSetup'
import type { GeographicCity, LocalitySnapshot } from '../services/api/geography'
import type { MapCamera } from '../components/TedixMap'
import { personalCreationContext, type PersonalCreationContext } from '../features/creator/exercises/creationContext'
import { challengeStatus } from '../features/creator/exercises/personalExamples'
import { validateCustomExercises } from '../features/creator/exercises/persistenceValidation'
import { applyExerciseDrafts, hydrateExerciseDrafts, reconcileExerciseDrafts } from '../features/creator/exercises/templateExercises'
import { experimentalEntries, selectedAssignment, experimentLabel, discardExperiment, persistenceExplanation, submissionExplanation, type AuthoringDrafts } from '../features/creator/exercises/experimentDrafts'
import { ChallengeAuthoring } from '../features/creator/exercises/ChallengeAuthoring'
import { localContentValidation, localBindingValidation, localContractError } from '../features/creator/localValidation'
import { geographyApi } from '../services/api/geography'
import { canReviseTemplate, sameTemplateState } from '../features/creator/templateLifecycle'
import { LocalGeographySelector } from '../features/creator/LocalGeographySelector'
import { editMissionStory, missionStoryFields, type TemplateMission } from '../features/creator/mission'
import { ApiError } from '../services/api/client'
import { TemplateReadContext } from '../features/creator/TemplateReadContext'
import { DeleteTemplateDialog } from '../features/creator/DeleteTemplateDialog'
import { CreatorStudioNavigation } from '../features/creator/CreatorStudioNavigation'
import { CreatorCustomRequests, linkErrorMessage } from '../features/creator/CreatorCustomRequests'
import { creatorCustomRequestsApi, type CreatorCustomRequest } from '../services/api/operations'
import { TemplateCreationChooser } from '../features/creator/TemplateCreationChooser'
import { prefillSignalLandmarks } from '../features/creator/signalLandmarks'
import { readRouteProposal } from '../features/creator/routeResearch'
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { organizerFeatures, signalNormalCheckpointNames } from '../data/organizerTemplates'
import { OrganizerHeader } from './OrganizerFlow'
import { CheckpointGameplayEditor, GameplayScoring } from '../features/creator/CheckpointGameplayEditor'
import { createNormalGameplay, hydrateGameplay, serializeGameplay, gameplayValidation, removeTeamGameplay, type CheckpointGameplay } from '../features/creator/checkpointGameplay'
import { FinishPointEditor } from '../features/creator/FinishPointEditor'
import { finishPointConfiguration, finishPointValidation, type FinishPoint, type FinishPointDraft } from '../features/creator/finishPoint'
import { RouteEditor } from '../features/creator/RouteEditor'
import { ParticipantPreview } from '../features/creator/ParticipantPreview.tsx'
import { WalkingRouteInspection } from '../features/creator/WalkingRouteValidation'
import { buildGeographyConfiguration, createCheckpointDrafts, isGeographyComplete, resizeCheckpointDrafts } from '../features/creator/checkpointGeography'
import { creatorTemplatesApi, type CreatorTemplate, type CreatorTemplateContent, type StarterTemplate } from '../services/api/creatorTemplates'
import { confirmAllocatedTemplate, creatorTemplateError, hydratePersistedGeography, normalizeTemplateKey, persistCreatorTemplate, templateContentEqual } from '../features/creator/templatePersistence'

const field = 'mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold outline-none focus:border-emerald-500'
const checkpointFeatures = new Set(['personal', 'team', 'navigation'])
export const MIN_NORMAL_CHECKPOINTS = 1
export const MAX_NORMAL_CHECKPOINTS = 20
export const SIGNAL_NORMAL_CHECKPOINTS = 6

export function normalCheckpointNames(count: number, context: 'legacy' | 'modern' = 'legacy') {
  return Array.from({ length: count }, (_, index) => (context === 'legacy' ? signalNormalCheckpointNames[index] : undefined) ?? `Checkpoint ${index + 1}`)
}

export function clampNormalCheckpointCount(count: number) {
  return Math.min(MAX_NORMAL_CHECKPOINTS, Math.max(MIN_NORMAL_CHECKPOINTS, count))
}

function Shell({ children }: { children: ReactNode }) {
  return <main className="h-dvh overflow-y-auto bg-slate-100 text-slate-950"><OrganizerHeader logoutTo="/creator/sign-in" showProfile /><div className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">{children}</div></main>
}

function Progress({ done, total }: { done: number; total: number }) {
  const percent = Math.round(done / total * 100)
  return <div className="min-w-44"><div className="flex justify-between text-xs font-bold"><span>{done} of {total} acknowledged</span><span>{percent}%</span></div><div className="mt-2 h-2 rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${percent}%` }} /></div></div>
}

function CheckpointCountEditor({ count, onChange }: { count: number; onChange: (count: number) => void }) {
  const route = Array.from({ length: count + 1 }, (_, index) => String(index + 1).padStart(2, '0')).join(' → ')
  return <div className="mt-5">
    <p className="text-sm text-slate-600">Choose the total number of checkpoints, including the FinishPoint.</p>
    <div className="mt-5 flex items-center gap-4" aria-label="Number of Checkpoints">
      <button type="button" aria-label="Remove checkpoint" disabled={count === MIN_NORMAL_CHECKPOINTS} onClick={() => onChange(clampNormalCheckpointCount(count - 1))} className="grid h-12 w-12 place-items-center rounded-xl border border-slate-300 text-xl font-bold disabled:opacity-40">−</button>
      <label className="text-center text-xs font-bold uppercase text-slate-500">Number of checkpoints<input aria-label="Total checkpoint count" className="mt-1 block h-12 w-24 rounded-xl border border-slate-300 text-center text-xl font-bold" type="number" min={MIN_NORMAL_CHECKPOINTS + 1} max={MAX_NORMAL_CHECKPOINTS + 1} value={count + 1} onChange={event => onChange(clampNormalCheckpointCount((Number(event.target.value) || MIN_NORMAL_CHECKPOINTS + 1) - 1))} /></label>
      <button type="button" aria-label="Add checkpoint" disabled={count === MAX_NORMAL_CHECKPOINTS} onClick={() => onChange(clampNormalCheckpointCount(count + 1))} className="grid h-12 w-12 place-items-center rounded-xl border border-slate-300 text-xl font-bold disabled:opacity-40">+</button>
    </div>
    <div className="mt-5 rounded-xl bg-[#031b14] p-5 text-white"><p className="text-xs font-bold uppercase text-emerald-300">Participant preview</p><p className="mt-3 overflow-x-auto whitespace-nowrap text-lg font-bold">{route} 🚩</p><p className="mt-3 text-sm text-slate-200">{count + 1} checkpoints, including the FinishPoint.</p><p className="mt-1 text-sm font-bold text-emerald-300">Checkpoint {count + 1} is the FinishPoint.</p></div>
    <p className="mt-3 text-xs font-bold text-slate-500">Allowed range: {MIN_NORMAL_CHECKPOINTS + 1}–{MAX_NORMAL_CHECKPOINTS + 1} checkpoints, including the FinishPoint.</p>
  </div>
}

function CheckpointEditor({ context, names, checkpointCount, featureId, gameplay, terminal, onTerminalChange, onChange, drafts, onDraftsChange }: { context: PersonalCreationContext; drafts: AuthoringDrafts; onDraftsChange: (value: AuthoringDrafts) => void; terminal?: CheckpointGameplay; onTerminalChange: (value: CheckpointGameplay) => void; names: string[]; checkpointCount: number; featureId: string; gameplay: CheckpointGameplay[]; onChange: (value: CheckpointGameplay[]) => void }) {
  const [checkpoint, setCheckpoint] = useState(0)
  const [source, setSource] = useState<'approved' | 'new'>('approved')
  const index = Math.min(checkpoint, featureId === 'navigation' ? checkpointCount - 1 : checkpointCount)
  const checkpointNames = [...Array.from({ length: checkpointCount }, (_, number) => names[number] ?? `Checkpoint ${number + 1}`), 'FinishPoint']
  const selected = index === checkpointCount ? terminal : gameplay[index]
  const update = (value: CheckpointGameplay) => index === checkpointCount ? onTerminalChange({ ...value, role: 'terminal' }) : onChange(Array.from({ length: Math.max(checkpointCount, gameplay.length) }, (_, number) => number === index ? value : gameplay[number] ?? {}))
  const gameplayField = featureId === 'personal' ? 'kind' : featureId === 'team' ? 'teamKind' : 'navigationMode'
  const slotKey = index === checkpointCount ? 'terminal' : String(index)
  return <div className="mt-5">
    <div className="flex gap-2 overflow-x-auto pb-2" aria-label="Checkpoint selector">{checkpointNames.map((name, number) => <button key={`${number}-${name}`} title={featureId === 'personal' || featureId === 'team' ? `${name} · ${challengeStatus(number === checkpointCount ? terminal : gameplay[number], drafts[`${gameplayField}:${number === checkpointCount ? 'terminal' : number}`], featureId)}` : name} aria-label={`Checkpoint ${number + 1}${number === checkpointCount ? ", FinishPoint" : ""}`} disabled={featureId === 'navigation' && number === checkpointCount} type="button" onClick={() => setCheckpoint(number)} className={`grid h-11 min-w-11 shrink-0 whitespace-nowrap place-items-center rounded-full border px-3 text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed ${index === number ? 'border-slate-950 bg-slate-950 text-white' : 'border-slate-300 bg-white'}`}>{number === checkpointCount ? 'FinishPoint 🚩' : number + 1}{(featureId === 'personal' || featureId === 'team') && <span className="text-xs" aria-hidden="true">{({ 'Challenge assigned': '●', 'No challenge assigned': '○', 'Unsaved changes': '*', 'Challenge incomplete': '!' } as Record<string, string>)[challengeStatus(number === checkpointCount ? terminal : gameplay[number], drafts[`${gameplayField}:${number === checkpointCount ? 'terminal' : number}`], featureId)]}</span>}</button>)}</div>{featureId === 'navigation' && <p className="mt-2 text-sm text-slate-500">The FinishPoint has no next checkpoint.</p>}
    <p className="mt-2 text-sm font-bold">{checkpointNames[index]}</p>{(featureId === 'personal' || featureId === 'team') && <p aria-label="Challenge status" className="mt-1 text-sm text-slate-600">{challengeStatus(selected, drafts[`${gameplayField}:${slotKey}`], featureId)}</p>}
    {index === checkpointCount && !terminal && <button type="button" className="mt-4 min-h-12 rounded-xl border border-slate-300 px-4 font-bold" onClick={() => onTerminalChange({ role: 'terminal' })}>Configure FinishPoint gameplay</button>}
    {gameplayField === 'navigationMode' ? <>
    <div className="mt-4 flex rounded-xl bg-slate-100 p-1"><button type="button" aria-pressed={source === 'approved'} onClick={() => setSource('approved')} className={`min-h-10 flex-1 rounded-lg text-sm font-bold ${source === 'approved' ? 'bg-white shadow' : ''}`}>Approved component</button><button type="button" aria-pressed={source === 'new'} onClick={() => setSource('new')} className={`min-h-10 flex-1 rounded-lg text-sm font-bold ${source === 'new' ? 'bg-white shadow' : ''}`}>Create new</button></div>
    {source === 'approved' ? <>
      <CheckpointGameplayEditor fields={[gameplayField]} value={selected ?? {}} onChange={update} />
      <NavigationClueFields key={slotKey} value={selected ?? {}} destinationName={checkpointNames[index + 1]} onChange={update} />
      <NavigationPreview value={selected ?? {}} checkpointName={checkpointNames[index]} destinationName={checkpointNames[index + 1]} />
    </> : <PrototypeComponentEditor key={`${featureId}-${index}`} isChallenge={featureId !== 'navigation'} checkpointName={checkpointNames[index]} />}
    </> : <ChallengeAuthoring context={{ ...context, usedPersonalIds: [...gameplay.filter((_, number) => number !== index), ...(index === checkpointCount ? [] : terminal ? [terminal] : [])].flatMap(cp => { const a = cp.libraryAllocations?.personal; return a && 'contentId' in a && a.contentId ? [a.contentId] : [] }) }} key={`${gameplayField}:${index}`} field={gameplayField} value={selected ?? {}} onChange={update} draft={drafts[`${gameplayField}:${index === checkpointCount ? 'terminal' : index}`]} onDraftChange={draft => onDraftsChange({ ...drafts, [`${gameplayField}:${index === checkpointCount ? 'terminal' : index}`]: draft })} />}

  </div>
}

function PrototypeComponentEditor({ isChallenge, checkpointName }: { isChallenge: boolean; checkpointName: string }) {
  const [draft, setDraft] = useState({ name: '', instructions: '', format: 'Single choice · up to 3 options', answer: '', difficulty: 'Easy', options: '', hint: '', solution: '' })
  const change = (key: keyof typeof draft, value: string) => setDraft(current => ({ ...current, [key]: value }))
  return <section className="mt-4 space-y-4" aria-label="Prototype component authoring">
    <p role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">Prototype-only · not yet persistable. These fields are not saved or submitted and reset when you leave this editor. Saving keeps the approved navigation.</p>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-bold sm:col-span-2">Component name<input className={field} value={draft.name} onChange={event => change('name', event.target.value)} /></label>
      {isChallenge && <label className="text-sm font-bold sm:col-span-2">Challenge format<select className={field} value={draft.format} onChange={event => change('format', event.target.value)}>{['Single choice · up to 3 options', 'Multiple choice · up to 3 options', 'True / False', 'Match the pairs · up to 3 pairs'].map(format => <option key={format}>{format}</option>)}</select></label>}
      <label className="text-sm font-bold sm:col-span-2">Participant instructions<textarea className={`${field} min-h-20 py-3`} value={draft.instructions} onChange={event => change('instructions', event.target.value)} /></label>
      {isChallenge && <>
        <label className="text-sm font-bold">Correct answer<input className={field} value={draft.answer} onChange={event => change('answer', event.target.value)} /></label>
        <label className="text-sm font-bold">Difficulty<select className={field} value={draft.difficulty} onChange={event => change('difficulty', event.target.value)}>{['Easy', 'Medium', 'Advanced'].map(difficulty => <option key={difficulty}>{difficulty}</option>)}</select></label>
        <label className="text-sm font-bold sm:col-span-2">Options or pairs<textarea className={`${field} min-h-20 py-3`} value={draft.options} onChange={event => change('options', event.target.value)} /></label>
        <label className="text-sm font-bold">Hint<textarea className={`${field} min-h-20 py-3`} value={draft.hint} onChange={event => change('hint', event.target.value)} /></label>
        <label className="text-sm font-bold">Solution<textarea className={`${field} min-h-20 py-3`} value={draft.solution} onChange={event => change('solution', event.target.value)} /></label>
      </>}
    </div>
    <NavigationPreview value={{}} checkpointName={checkpointName} prototype={draft} />
  </section>
}

function RewardBoundary() {
  return <div className="mt-5 space-y-4"><div className="rounded-xl border border-violet-200 bg-violet-50 p-5"><p className="text-xs font-bold uppercase text-violet-800">Organizer and Admin responsibility</p><h4 className="mt-2 text-lg font-bold">Prizes are not stored in the Hunt template</h4><p className="mt-2 text-sm leading-6 text-violet-950">Organizers allocate leaderboard and special rewards. Admin manages physical inventory; prize identity stays hidden until final results.</p></div><div className="rounded-xl border border-slate-200 p-5"><div className="flex flex-wrap justify-between gap-3"><div><p className="text-xs font-bold uppercase text-emerald-700">Optional reusable definition</p><h4 className="mt-2 text-lg font-bold">Propose a Special Award</h4><p className="mt-1 text-sm text-slate-500">Define a measurable, theme-independent award for Admin approval. This does not allocate a prize.</p></div><span className="h-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Admin approval required</span></div><div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-bold">Scope<select className={field}><option>Team</option><option>Personal</option></select></label><label className="text-sm font-bold">Metric<select className={field}><option>Challenge accuracy</option><option>Participation consistency</option><option>Improvement from first checkpoint</option><option>Verified contribution rate</option><option>Efficient hint use</option></select></label><label className="text-sm font-bold sm:col-span-2">Award name<input className={field} placeholder="Generic award name" /></label><label className="text-sm font-bold sm:col-span-2">Winning rule and tie-breaker<textarea className={`${field} min-h-20 py-3`} /></label><label className="text-sm font-bold sm:col-span-2">Short description<textarea className={`${field} min-h-20 py-3`} /></label></div><p className="mt-4 text-xs font-bold text-slate-500">Physical-prize eligibility excludes previous physical leaderboard winners. Virtual rewards do not affect eligibility.</p></div></div>
}

export function CreatorStudioPage() {
  const navigate = useNavigate()
  const [choosing, setChoosing] = useState(false)
  const creating = useRef(false)
  const [creatingStarter, setCreatingStarter] = useState(false)
  const [starterError, setStarterError] = useState('')
  const createStarter = async (starter: StarterTemplate) => {
    if (creating.current) return
    creating.current = true; setCreatingStarter(true); setStarterError('')
    try {
      const draft = await creatorTemplatesApi.createStarterDraft(starter)
      navigate(`/create?template=${encodeURIComponent(draft.key)}`)
    } catch (reason) { setStarterError(creatorTemplateError(reason, 'starter')) }
    finally { creating.current = false; setCreatingStarter(false) }
  }
  const [studioParams] = useSearchParams()
  const [templates, setTemplates] = useState<CreatorTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const loadSequence = useRef(0)
  const load = async () => {
    const sequence = ++loadSequence.current
    setLoading(true); setError('')
    try {
      const records = await creatorTemplatesApi.list()
      if (sequence === loadSequence.current) setTemplates(records)
    } catch (reason) {
      if (sequence === loadSequence.current) {
        if (reason instanceof ApiError && [401, 403, 404].includes(reason.status ?? 0)) setTemplates([])
        setError(creatorTemplateError(reason, 'load'))
      }
    } finally { if (sequence === loadSequence.current) setLoading(false) }
  }
  const [deleteTarget, setDeleteTarget] = useState<CreatorTemplate | null>(null)
  const [deleting, setDeleting] = useState(false)
  const deletingRequest = useRef(false)
  const [deleteError, setDeleteError] = useState('')
  const deleteTrigger = useRef<HTMLButtonElement | null>(null)
  const templatesHeading = useRef<HTMLHeadingElement>(null)
  const restoreDeleteFocus = () => {
    if (deleteTrigger.current?.isConnected && !deleteTrigger.current.disabled) deleteTrigger.current.focus()
    else templatesHeading.current?.focus()
  }
  const confirmDelete = async () => {
    if (!deleteTarget || deletingRequest.current) return
    deletingRequest.current = true; setDeleting(true); setDeleteError('')
    try {
      await creatorTemplatesApi.delete(deleteTarget.key)
    } catch (reason) {
      setDeleteError(creatorTemplateError(reason, 'delete'))
      deletingRequest.current = false; setDeleting(false)
      return
    }
    // Only a confirmed DELETE can initiate a refresh; never remove cards locally.
    setDeleteTarget(null)
    await load()
    deletingRequest.current = false; setDeleting(false)
    // The deleted trigger may have disappeared after the authoritative list refresh.
    if (!deleteTrigger.current?.isConnected && (document.activeElement === document.body || document.activeElement === templatesHeading.current)) templatesHeading.current?.focus()
  }
  useEffect(() => { void load(); return () => { ++loadSequence.current } }, [])
  return <Shell><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Creator Studio</h1><p hidden={studioParams.get('studio') === 'content'} className="mt-3 text-slate-600">Create and manage Hunt templates.</p>
    <CreatorStudioNavigation />
    {choosing && <TemplateCreationChooser creating={creatingStarter} error={starterError} onScratch={() => { if (!creating.current) navigate('/create?category=local') }} onStarter={createStarter} onClose={() => setChoosing(false)} onCheckTemplates={() => { setChoosing(false); load() }} />}
    {!choosing && creatingStarter && <p role="status" className="mt-3 text-sm font-bold text-emerald-800">Creating Signal Cluj draft…</p>}
    {!choosing && starterError && <p role="alert" className="mt-3 text-sm text-red-800">{starterError}</p>}
    <div hidden={studioParams.get('studio') === 'content'}>
    {error && <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-900">{error}<button type="button" className="ml-3 underline" onClick={load}>Retry</button></div>}
    <h2 id="my-templates" ref={templatesHeading} tabIndex={-1} className="mt-8 text-2xl font-bold">My Templates</h2>
    {deleteTarget && <DeleteTemplateDialog name={deleteTarget.content.displayName} deleting={deleting} error={deleteError} onCancel={() => setDeleteTarget(null)} onConfirm={() => void confirmDelete()} restoreFocus={restoreDeleteFocus} />}
    {!deleteTarget && deleteError && <p role="alert" className="mt-4 text-sm text-red-900">{deleteError} <button type="button" onClick={() => { setDeleteError(''); void load() }} className="min-h-12 px-3 font-bold underline">Refresh My Templates</button></p>}
    <section className="mt-8 space-y-4" aria-label="Creator Templates" aria-busy={loading}>
      {loading && templates.length === 0 ? <p className="rounded-2xl bg-white p-5">Loading Creator Templates…</p>
        : templates.length === 0 && error ? null : templates.length === 0 ? <p className="rounded-2xl bg-white p-5 text-slate-600">No templates yet. Choose Create Template to get started.</p>
        : templates.map(item => {
          const editable = item.status === 'draft' || item.status === 'changes_requested'
          return <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={item.key}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 break-words">
                <h2 className="mt-2 text-xl font-bold">{item.content.displayName}</h2>
                <TemplateReadContext template={item} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link className="min-h-12 rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold focus-visible:outline focus-visible:outline-2" to={`/create?template=${encodeURIComponent(item.key)}`}>{canReviseTemplate(item) ? 'Revise' : editable ? 'Edit template' : 'View template'}</Link>
                {editable && <button type="button" aria-haspopup="dialog" disabled={deleting} onClick={event => {
                  deleteTrigger.current = event.currentTarget
                  setDeleteError(''); setDeleteTarget(item)
                }} className="min-h-12 rounded-xl px-4 py-3 text-sm text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 disabled:opacity-50">Delete</button>}
              </div>
            </div>
          </article>
        })}
    </section>
    {!loading && <CreatorCustomRequests templates={templates} />}
    <details className="mt-8 text-sm text-slate-600"><summary className="min-h-12 cursor-pointer py-3 font-bold">Legacy compatibility</summary><button type="button" aria-haspopup="dialog" onClick={() => setChoosing(true)} className="min-h-12 rounded-xl border border-slate-300 px-4 font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700">Create Legacy Template</button></details>
    </div></Shell>
}

/** Route identity owns the complete editor state; a new creation path cannot reuse a prior Template. */
export function CreatorTemplateEditorPage() {
  const [params] = useSearchParams()
  const identity = params.get('template') ? `template:${params.get('template')}` : `new:${params.get('category') === 'universal' ? 'universal' : 'local'}`
  return <CreatorTemplateEditor key={identity} />
}

function CreatorTemplateEditor() {
  const [searchParams] = useSearchParams()
  const templateKey = searchParams.get('template')
  const newLocal = !templateKey && searchParams.get('category') !== 'universal'
  // Building for an assigned custom Hunt request: the new Local draft is linked to it on first save.
  const customRequestId = newLocal ? searchParams.get('customRequest') : null
  const [customBrief, setCustomBrief] = useState<CreatorCustomRequest | null>(null)
  const [customLinkNotice, setCustomLinkNotice] = useState('')
  useEffect(() => {
    if (!customRequestId) return
    let live = true
    creatorCustomRequestsApi.list().then(list => { if (live) setCustomBrief(list.find(r => r.id === customRequestId) ?? null) }).catch(() => undefined)
    return () => { live = false }
  }, [customRequestId])
  const newUniversal = !templateKey && searchParams.get('category') === 'universal'
  const blankNew = newUniversal || newLocal
  const steps = ['Template details', 'Use requirements', 'Mission template & story', 'Template status']
  const [section, setSection] = useState<'setup' | 'checkpoints' | 'advanced' | 'review'>('setup')
  // Visit once, then hide: editor-local draft/view/dialog state survives navigation.
  const [visitedFeatures, setVisitedFeatures] = useState<Set<number>>(new Set([0]))
  const [componentModes, setComponentModes] = useState<Record<string, 'existing' | 'new'>>({})
  const [step, setStep] = useState(0), [stepDone, setStepDone] = useState<Set<number>>(new Set())
  const [featureIndex, setFeatureIndex] = useState(0), [featureDone, setFeatureDone] = useState<Set<string>>(new Set())
  const [checkpointCount, setCheckpointCount] = useState(SIGNAL_NORMAL_CHECKPOINTS)
  // Geographic drafts are Creator Template authority; unpositioned checkpoints deliberately have no coordinates.
  const [checkpointDrafts, setCheckpointDrafts] = useState(() => createCheckpointDrafts(SIGNAL_NORMAL_CHECKPOINTS, normalCheckpointNames(SIGNAL_NORMAL_CHECKPOINTS, blankNew ? 'modern' : 'legacy')))
  const [gameplayEdited, setGameplayEdited] = useState(false)
  const [challengeDrafts, setChallengeDrafts] = useState<AuthoringDrafts>({})
  const challengeDraftsRef = useRef(challengeDrafts); challengeDraftsRef.current = challengeDrafts
  const experiments = experimentalEntries(challengeDrafts)
  const [saveNotice, setSaveNotice] = useState('')
  useEffect(() => { setChallengeDrafts({}); setSaveNotice('') }, [templateKey])
  const [normalGameplay, setNormalGameplay] = useState<CheckpointGameplay[]>(() => createNormalGameplay(SIGNAL_NORMAL_CHECKPOINTS, 'modern'))
  const [terminalGameplay, setTerminalGameplay] = useState<CheckpointGameplay | undefined>({ role: 'terminal' })
  // A name-only research prefill is local context; authoring FinishPoint still uses existing validation.
  const [finishPointEdited, setFinishPointEdited] = useState(false)
  const [finishLocationOpen, setFinishLocationOpen] = useState(false)
  const [finishPointDraft, setFinishPointDraft] = useState<FinishPointDraft | undefined>(undefined)
  const [verifiedPositions, setVerifiedPositions] = useState<Set<number>>(new Set())
  const [routeSafety, setRouteSafety] = useState<Set<string>>(new Set())
  const [templateConfiguration, setTemplateConfiguration] = useState(() => blankNew ? { normalCheckpointCount: SIGNAL_NORMAL_CHECKPOINTS, checkpointPositions: [] } : buildGeographyConfiguration(SIGNAL_NORMAL_CHECKPOINTS, checkpointDrafts))
  const [selections, setSelections] = useState<Record<string, number>>({})
  const [routeSafe, setRouteSafe] = useState(false), [previewed, setPreviewed] = useState(false), [tested, setTested] = useState(false)
  const previewTrigger = useRef<HTMLButtonElement>(null)
  const featureHeading = useRef<HTMLHeadingElement>(null)
  const [previewContent, setPreviewContent] = useState<CreatorTemplateContent | null>(null)
  const [localValidationAttempted, setLocalValidationAttempted] = useState(false), [validating, setValidating] = useState(false)
  const [validatedLocal, setValidatedLocal] = useState(''), [localityError, setLocalityError] = useState('')
  const [poolGeography, setPoolGeography] = useState<GeographicCity | null>(null)
  const [selectedCity, setSelectedCity] = useState<LocalitySnapshot | null>(null)
  const [citySearchPending, setCitySearchPending] = useState(false)
  const [setupError, setSetupError] = useState('')
  // Navigation progress only; locality authority remains the existing UUID/snapshot.
  const [setupContinuation, setSetupContinuation] = useState(0)
  const cityChangeConfirmed = useRef(false)
  const mapCamera = useRef<MapCamera | null>(null)
  const [cityCameraRequest, setCityCameraRequest] = useState<MapCamera>()
  const [localityChange, setLocalityChange] = useState<string | null | undefined>(undefined)
  const [persisted, setPersisted] = useState<CreatorTemplate | null>(null)
  const [arrivalNotes, setArrivalNotes] = useState<Record<number, string>>({})
  const [stableKey, setStableKey] = useState<string | null>(templateKey)
  const [loadingTemplate, setLoadingTemplate] = useState(Boolean(templateKey))
  const readSequence = useRef(0)
  const [reload, setReload] = useState(0)
  const [conflict, setConflict] = useState(false)
  const mutationLock = useRef(false)
  const [uncertain, setUncertain] = useState(false)
  const [saving, setSaving] = useState(false), [submitting, setSubmitting] = useState(false)
  const [saveError, setSaveError] = useState(''), [submitError, setSubmitError] = useState(''), [loadError, setLoadError] = useState('')
  const [mission, setMission] = useState<TemplateMission>({ name: blankNew ? '' : 'Restore the Signal' })
  const [details, setDetails] = useState({ name: blankNew ? '' : 'Signal: Cluj Napoca', summary: blankNew ? '' : 'Restore six linked relay points, trace the signal to its source and restart the final transmitter together.', category: 'Mathematics', age: '12–16', duration: '90', language: 'English', participants: '16–40', teamSize: '3–5', format: 'Team Hunters', environment: blankNew ? '' : 'Outdoor · walkable city centre', equipment: 'One phone per team', difficulty: 'Organizer sets', theme: blankNew ? 'Mixed' : 'Smart Theme (Signal)', briefing: blankNew ? '' : 'Restore six linked relay points and unlock the route to the City Wall FinishPoint.' })
  // Entered values must be valid everywhere; whether blank details block submission awaits client confirmation.
  const detailErrors = useMemo(() => validateTemplateDetails(details, false), [details])
  const universal = persisted ? persisted.category === 'universal' : newUniversal
  const local = persisted ? persisted.category === 'local' : newLocal
  const classified = universal || local
  const effectiveLocality = localityChange === undefined ? persisted?.localityId : localityChange
  const city = selectedCity ?? (localityChange === undefined ? persisted?.localitySnapshot : null)
  const localitySelectionRef = useRef(effectiveLocality); localitySelectionRef.current = effectiveLocality
  useEffect(() => { mapCamera.current = null; setCityCameraRequest(undefined); setSelectedCity(null); setCitySearchPending(false); setSetupError('') }, [templateKey])
  const setupReady = !local || !citySearchPending && !!effectiveLocality && !!city?.countryCode && city.id === effectiveLocality
  const provisionalClujMap = local && (!setupReady || !city || !Number.isFinite(city.latitude) || Math.abs(city.latitude) > 90 || !Number.isFinite(city.longitude) || Math.abs(city.longitude) > 180)
  // Reopened drafts retain non-geographic editing/recovery even with an unavailable registry.
  const builderAccessible = !local || !!templateKey && !!persisted || setupContinuation > 0
  useEffect(() => {
    if (!setupContinuation) return
    document.getElementById('template-setup')?.scrollIntoView({ block: 'start' })
    document.getElementById('template-setup-heading')?.focus()
  }, [setupContinuation])
  const changeCity = (place: LocalitySnapshot | null, geography?: GeographicCity) => {
    setPoolGeography(geography ?? null)
    setSelectedCity(place); setSetupError('')
    if (place) cityChangeConfirmed.current = false
    const valid = place && Number.isFinite(place.latitude) && Math.abs(place.latitude) <= 90 && Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180
    const camera = valid ? { latitude: place.latitude, longitude: place.longitude, zoom: 12 } : null
    mapCamera.current = camera; setCityCameraRequest(camera ?? undefined)
  }
  const confirmCityChange = (id: string | null | undefined) => {
    const next = id === undefined ? persisted?.localityId : id
    if (next === effectiveLocality) return true
    const positioned = [...checkpointDrafts, ...(finishPointDraft ? [finishPointDraft] : [])].some(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude))
    if (!positioned || cityChangeConfirmed.current) return true
    const accepted = window.confirm('Change the city for this Hunt? Existing checkpoint and FinishPoint positions will stay where they are. Review or reposition them before submitting.')
    if (accepted) cityChangeConfirmed.current = true
    return accepted
  }
  const challengeContext = useMemo(() => ({ ...personalCreationContext(persisted), poolDefaults: { category: details.category, grade: (templateConfiguration as { grade?: unknown }).grade, classification: universal ? 'universal' as const : local ? 'local' as const : null, location: city, geography: poolGeography } }), [persisted, details.category, (templateConfiguration as { grade?: unknown }).grade, universal, local, city, poolGeography])
  // const features = organizerFeatures.filter(item => !['positions', 'final'].includes(item.id))
  const features = organizerFeatures.filter(item => {
    if (['positions', 'final'].includes(item.id)) {
      return false
    }

    // Team Challenge is hidden only for Single Hunters. Templates saved before the format
    // field existed have no format and keep their Team Challenge.
    if (item.id === 'team' && details.format === 'Single Hunters') {
      return false
    }

    return true
  })
  const feature = features[Math.min(featureIndex, features.length - 1)]
  const advancedIds = new Set(['map', 'results', 'rewards'])
  // Checkpoints & Challenges (4 steps) and Advanced (3 steps); each ends with a CTA to the next section.
  const checkpointStepIds = features.filter(item => !advancedIds.has(item.id)).map(item => item.id)
  const advancedStepIds = features.filter(item => advancedIds.has(item.id)).map(item => item.id)
  const featureGroup = advancedIds.has(feature.id) ? advancedStepIds : checkpointStepIds
  const featurePosition = featureGroup.indexOf(feature.id)
  const lastFeatureStep = featurePosition === featureGroup.length - 1
  const featureGroupReady = featureGroup.slice(0, -1).every(id => featureDone.has(id))
  const setupReadyToLeave = steps.slice(0, -1).every((_, index) => stepDone.has(index)) && builderAccessible
  const selectFeature = (index: number) => {
    setFeatureIndex(index)
    setVisitedFeatures(current => new Set([...current, index]))
    setSection(advancedIds.has(features[index].id) ? 'advanced' : 'checkpoints')
  }
  const openSection = (next: typeof section) => {
    setSection(next)
    if (next === 'checkpoints' && advancedIds.has(feature.id)) selectFeature(0)
    if (next === 'advanced' && !advancedIds.has(feature.id)) selectFeature(features.findIndex(item => item.id === 'map'))
  }
  const routeResearch = useMemo(() => {
    const research = persisted?.content.routeResearch
    const proposal = readRouteProposal(research)
    if (!proposal || !Object.keys(arrivalNotes).length) return research
    return {
      ...(research as Record<string, unknown>),
      proposal: { ...proposal, candidates: proposal.candidates.map(candidate => ({
        ...candidate,
        arrivalArea: arrivalNotes[candidate.role === 'terminal' ? 0 : candidate.checkpoint!] ?? candidate.arrivalArea,
      })) },
    }
  }, [arrivalNotes, persisted])
  const baseTemplateContent = useMemo<CreatorTemplateContent>(() => ({
    ...persisted?.content,
    ...(routeResearch !== undefined ? { routeResearch } : {}),
    key: stableKey ?? normalizeTemplateKey(details.name),
    version: persisted?.version ?? 1,
    displayName: details.name,
    theme: details.theme,
    mission,
    configuration: { ...finishPointConfiguration(templateConfiguration, finishPointDraft, finishPointEdited), ...(!finishPointEdited && finishPointDraft && persisted?.content.configuration.finishPoint ? { finishPoint: finishPointDraft as FinishPoint } : {}), summary: details.summary, category: details.category, ageRange: details.age, durationMinutes: details.duration.trim() ? Number(details.duration) : undefined, language: details.language, participants: details.participants, teamSize: details.teamSize, format: details.format, environment: details.environment, equipment: details.equipment, difficulty: details.difficulty, briefing: details.briefing },
    scoring: { ...(persisted?.content.scoring ?? { model: 'platform' }), ...(Object.keys(selections).length ? { selections } : {}) },
    checkpoints: persisted && !gameplayEdited && ((templateConfiguration.normalCheckpointCount === undefined && templateConfiguration.checkpointPositions === undefined) || persisted.content.checkpoints.every(entry => !!entry && typeof entry === 'object' && ['normal', 'terminal'].includes((entry as CheckpointGameplay).role ?? ''))) && checkpointCount === persisted.content.checkpoints.filter(entry => (entry as CheckpointGameplay).role !== 'terminal').length ? persisted.content.checkpoints : serializeGameplay(normalGameplay, checkpointCount, terminalGameplay, persisted?.content.checkpoints),
  }), [routeResearch, checkpointCount, checkpointDrafts, gameplayEdited, normalGameplay, terminalGameplay, finishPointDraft, finishPointEdited, details, mission, persisted, selections, stableKey, templateConfiguration])
  const activeChallengeDrafts = useMemo(() => {
    if (details.format !== 'Single Hunters') {
      return challengeDrafts
    }

    return Object.fromEntries(
      Object.entries(challengeDrafts).filter(
        ([key]) => !key.startsWith('teamKind:')
      )
    )
  }, [challengeDrafts, details.format])

  const exerciseAssignments = useMemo(() => {
    const checkpoints = details.format === 'Single Hunters'
      ? removeTeamGameplay(baseTemplateContent.checkpoints)
      : baseTemplateContent.checkpoints

    return applyExerciseDrafts(checkpoints, activeChallengeDrafts)
  }, [
    baseTemplateContent,
    activeChallengeDrafts,
    details.format
  ])
  const creatorTemplateContent = useMemo<CreatorTemplateContent>(
    () => ({
      ...baseTemplateContent,
      checkpoints: details.format === 'Single Hunters'
        ? exerciseAssignments.checkpoints
        : exerciseAssignments.checkpoints
    }),
    [baseTemplateContent, exerciseAssignments, details.format]
  )
  // const exerciseAssignments = useMemo(() => applyExerciseDrafts(baseTemplateContent.checkpoints, challengeDrafts), [baseTemplateContent, challengeDrafts])
  // const creatorTemplateContent = useMemo<CreatorTemplateContent>(() => ({ ...baseTemplateContent, checkpoints: exerciseAssignments.checkpoints }), [baseTemplateContent, exerciseAssignments])
  const challengeSubmissionBlocked = exerciseAssignments.errors.length > 0
  const uncoveredPoints = useMemo(() => classified ? pointsWithoutChallenge(creatorTemplateContent.checkpoints) : [], [classified, creatorTemplateContent])
  if (classified && persisted) {
    const saved = persisted.content.configuration
    for (const key of Object.keys(creatorTemplateContent.configuration)) {
      const value = creatorTemplateContent.configuration[key]
      if (!(key in saved) && (value === '' || value === 0 || value === undefined)) delete creatorTemplateContent.configuration[key]
    }
  }
  const workingSnapshot = JSON.stringify([creatorTemplateContent, challengeDrafts, localityChange])
  const workingSnapshotRef = useRef(workingSnapshot); workingSnapshotRef.current = workingSnapshot
  const unsaved = localityChange !== undefined || challengeSubmissionBlocked || (!persisted ? experiments.length > 0 || creatorTemplateContent.checkpoints.some(cp => !!(cp as CheckpointGameplay).libraryAllocations) : !templateContentEqual(creatorTemplateContent, persisted.content))
  const sessionOnlyWork = experiments.some(([, draft]) => selectedAssignment(draft) === 'predefined' || Object.keys(draft.customByType ?? {}).some(type => type !== draft.custom?.type))
  useEffect(() => {
    if (!unsaved && !sessionOnlyWork) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    const leave = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.hash && anchor.pathname === location.pathname && anchor.search === location.search) return
      if (anchor.href !== location.href && !window.confirm('Leave this editor? Unsaved Template changes and session-only exercise variants will be lost.')) { event.preventDefault(); event.stopPropagation() }
    }
    window.addEventListener('beforeunload', warn); document.addEventListener('click', leave, true)
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', leave, true) }
  }, [unsaved, sessionOnlyWork])
  const legacy = templateConfiguration.normalCheckpointCount === undefined && templateConfiguration.checkpointPositions === undefined
  const allInfo = hasRequiredCompletion(stepDone, requiredSetupIds), allFeatures = hasRequiredCompletion(featureDone, requiredFeatureIds)
  const checks = useMemo(() => [['Template Setup acknowledged', allInfo], ['Hunt Features acknowledged', allFeatures], ['Route reviewed this session', routeSafe], ['Participant journey previewed', previewed], ['Validation passed', tested]] as const, [allInfo, allFeatures, routeSafe, previewed, tested])
  const finishError = finishPointValidation(creatorTemplateContent.configuration, !universal) || gameplayValidation(creatorTemplateContent, true)
  const localErrors = localContentValidation(creatorTemplateContent)
  const localIdentity = JSON.stringify([creatorTemplateContent, localityChange, persisted?.localityId, persisted?.localitySnapshot])
  const localValid = !citySearchPending && localIdentity === validatedLocal && !Object.values(localErrors).some(Boolean) && localityChange === undefined
  const ready = !challengeSubmissionBlocked && (local ? localValid : universal ? !finishError : !finishError && checks.every(([, value]) => value) && (legacy || creatorTemplateContent.configuration.normalCheckpointCount === checkpointCount))
  useEffect(() => setRouteSafe(legacy || isGeographyComplete(checkpointDrafts, verifiedPositions, routeSafety.size, 6)), [checkpointDrafts, verifiedPositions, routeSafety, legacy])
  const hydrateRecord = (record: CreatorTemplate) => {
      // Saved content is authoritative, including explicit legacy copies and selected Universal content.
      const content = record.content, configuration = content.configuration
      const invalidGameplay = gameplayValidation(content)
      if (invalidGameplay) { setLoadError(invalidGameplay); return }
      setGameplayEdited(false); setValidatedLocal(''); setLocalityError(''); setLocalValidationAttempted(false)
      setPersisted(record); setCitySearchPending(false); setLocalityChange(undefined); setSelectedCity(null); setStableKey(record.key)
      setMission(content.mission)
      setDetails(current => ({ ...current, name: content.displayName, theme: content.theme,
        summary: String(configuration.summary ?? ''), category: String(configuration.category ?? ''), age: String(configuration.ageRange ?? ''), duration: String(configuration.durationMinutes ?? ''), language: String(configuration.language ?? ''), participants: String(configuration.participants ?? ''), teamSize: String(configuration.teamSize ?? ''), format: String(configuration.format ?? ''), environment: String(configuration.environment ?? ''), equipment: String(configuration.equipment ?? ''), difficulty: String(configuration.difficulty ?? ''), briefing: String(configuration.briefing ?? '') }))
      setChallengeDrafts(hydrateExerciseDrafts(content))
      const gameplay = hydrateGameplay(content)
      setNormalGameplay(gameplay.normal); setTerminalGameplay(gameplay.terminal)
      // Prefill only the local geographic working copy, never the approved starter content.
      setCheckpointCount(configuration.normalCheckpointCount ?? content.checkpoints.filter(entry => (entry as CheckpointGameplay).role !== 'terminal').length); setTemplateConfiguration(configuration)
      const geography = hydratePersistedGeography(configuration)
      const prefilled = prefillSignalLandmarks(content.displayName, readRouteProposal(content.routeResearch), geography.checkpointDrafts, configuration.finishPoint ? { ...configuration.finishPoint } : undefined, signalNormalCheckpointNames)
      setCheckpointDrafts(record.category ? geography.checkpointDrafts : prefilled.drafts)
      setFinishPointDraft(record.category ? configuration.finishPoint : prefilled.finish)
      setFinishPointEdited(false)
      setVerifiedPositions(geography.verifiedPositions)
      setRouteSafety(geography.routeSafety)
      const restoredSelections = (content.scoring.selections && typeof content.scoring.selections === 'object') ? content.scoring.selections as Record<string, number> : {}
      setSelections(restoredSelections)
      const completion = restoredCompletion()
      setStepDone(completion.setup)
      setFeatureDone(completion.features)
    setConflict(false); setUncertain(false)
  }
  useEffect(() => {
    const sequence = ++readSequence.current
    if (!templateKey) return () => { ++readSequence.current }
    setLoadingTemplate(true); setLoadError(''); setPersisted(null)
    creatorTemplatesApi.get(templateKey).then(record => {
      if (sequence !== readSequence.current) return
      hydrateRecord(record)
    }).catch(reason => { if (sequence === readSequence.current) setLoadError(creatorTemplateError(reason, 'load')) }).finally(() => { if (sequence === readSequence.current) setLoadingTemplate(false) })
    return () => { ++readSequence.current }
  }, [templateKey, reload])
  const discardSlotDraft = (key: string) => {
    if (!window.confirm('Discard unsaved content and retained type variants for this slot? The saved assignment will be restored.')) return
    setChallengeDrafts(current => {
      const next = discardExperiment(current, key)
      const saved = persisted && hydrateExerciseDrafts(persisted.content)[key]
      return saved ? { ...next, [key]: saved } : next
    })
  }
  const saveStep = () => {
    // Template details (step 0) and Use requirements (step 1) must be valid before moving on.
    const stepFields = step === 0 ? ['age', 'duration'] : step === 1 ? ['participants', 'teamSize'] : []
    if (stepFields.some(key => detailErrors[key as keyof typeof detailErrors])) return
    if (step === steps.length - 1) {
      if (!setupReadyToLeave) return
      setStepDone(current => new Set([...current, step])); setTested(false)
      openSection('checkpoints'); selectFeature(0)
      queueMicrotask(() => { featureHeading.current?.focus(); featureHeading.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }) })
      return
    }
    setStepDone(current => new Set([...current, step])); if (step < steps.length - 1) setStep(step + 1); setTested(false) }
  // Save the complete intended content; acknowledge only the snapshot that was sent.
  const persistWorkingTemplate = async (intent: SaveIntent, completedFeatures: ReadonlySet<string> = featureDone) => {
    if (validating || mutationLock.current || conflict || uncertain || saving || !completionAllowsSave(intent, classified, stepDone, completedFeatures, routeSafe)) return
    if (local && citySearchPending) { setSetupError('Choose a city from the search results before continuing or saving.'); return }
    if (detailErrorText(detailErrors)) { setSaveError(`Template details: ${detailErrorText(detailErrors)}`); return }
    const validation = finishPointValidation(creatorTemplateContent.configuration) || gameplayValidation(creatorTemplateContent) || validateCustomExercises(creatorTemplateContent).map(issue => `${issue.path}: ${issue.message}`).join('\n')
    if (validation) { setSaveError(validation); return }
    if (exerciseAssignments.errors.length) { setSaveError(exerciseAssignments.errors.join('\n')); return }
    const sentSnapshot = workingSnapshot
    const sentDrafts = structuredClone(challengeDrafts)
    const sentContent = structuredClone(creatorTemplateContent)
    const sequence = readSequence.current
    mutationLock.current = true
    setSaving(true); setSaveError(''); setSaveNotice('')
    try {
      if (persisted) {
        const latest = await creatorTemplatesApi.get(persisted.key)
        if (sequence !== readSequence.current) return
        if (!sameTemplateState(latest, persisted)) { setConflict(true); setSaveError('This Template changed on the server. Your edits are kept. Reopen the latest saved version before saving again.'); return }
        if (latest.status !== 'draft' && !canReviseTemplate(latest)) { setConflict(true); setSaveError('This version is submitted and cannot be edited. Reopen its current state.'); return }
      }
      // Immutable versions are created only on an explicit save or completion action, never per keystroke.
      const response = await persistCreatorTemplate(creatorTemplatesApi, creatorTemplateContent, persisted, universal ? 'universal' : local ? 'local' : undefined, local ? localityChange : undefined)
      const saved = await confirmAllocatedTemplate(creatorTemplatesApi, sentContent, response)
      if (!persisted && customRequestId && saved.category === 'local') {
        try { await creatorCustomRequestsApi.linkTemplate(customRequestId, saved.key); setCustomLinkNotice('Linked to the custom Hunt request. Submit it for Admin review when it is ready.') }
        catch (reason) { setCustomLinkNotice(`Saved, but not linked to the custom Hunt request: ${linkErrorMessage(reason)} You can link it from Creator Studio.`) }
      }
      if (sequence !== readSequence.current) return
      // Backend status, key, version and content are authoritative after every persistence response.
      const acknowledgedDrafts = reconcileExerciseDrafts(challengeDraftsRef.current, sentDrafts, saved.content)
      if (workingSnapshotRef.current === sentSnapshot) {
        if (classified) hydrateRecord(saved)
        else {
          setPersisted(saved); setStableKey(saved.key); setMission(saved.content.mission); setDetails(current => ({ ...current, name: saved.content.displayName }))
          const gameplay = hydrateGameplay(saved.content); setNormalGameplay(gameplay.normal); setTerminalGameplay(gameplay.terminal)
        }
        setChallengeDrafts(acknowledgedDrafts)
      } else {
        setPersisted(saved); setStableKey(saved.key)
        setChallengeDrafts(acknowledgedDrafts)
        // Keep all newer local fields. Only rebase same-slot persisted custom metadata.
        const rebase = (cp: CheckpointGameplay) => {
          const server = (saved.content.checkpoints as CheckpointGameplay[]).find(row => cp.role === 'terminal' ? row.role === 'terminal' : row.role !== 'terminal' && row.checkpoint === cp.checkpoint)
          const sent = (sentContent.checkpoints as CheckpointGameplay[]).find(row => cp.role === 'terminal' ? row.role === 'terminal' : row.role !== 'terminal' && row.checkpoint === cp.checkpoint)
          const rebased = reconcileAllocationCheckpoint(cp, sent, server)
          if (cp.libraryAllocations || sent?.libraryAllocations) return rebased
          return server?.customExercises ? { ...rebased, customExercises: structuredClone(server.customExercises) } : rebased
        }
        setNormalGameplay(current => current.map(rebase)); setTerminalGameplay(current => current ? rebase(current) : current)
      }
      setSaveNotice('Template version saved by the backend. Any edits made while saving remain unsaved.')
      document.getElementById('creator-review')?.scrollIntoView({ behavior: 'smooth' })
    } catch (reason) {
      if (sequence !== readSequence.current) return
      if (!persisted && (!(reason instanceof ApiError) || reason.status === null || reason.status >= 500)) { setUncertain(true); setSaveError('Creation could not be confirmed. Check My Templates and reopen the saved draft before creating another. Your input is kept here.') }
      else {
        if (local && reason instanceof ApiError && reason.details && typeof reason.details === 'object' && 'error' in reason.details && ['locality_not_found', 'locality_unavailable', 'invalid_input'].includes(String(reason.details.error))) { setSaveError('The selected locality could not be saved. Refresh the registry and select an active locality, keep the saved locality, or clear it. Your saved version is unchanged.'); }
        else if (persisted && (!(reason instanceof ApiError) || reason.status === null || reason.status === 409 || reason.status >= 500)) {
          setConflict(true); setSaveError('The saved version could not be confirmed or has changed. Reopen the latest saved version before saving again.')
        } else setSaveError(creatorTemplateError(reason, 'save'))
      }
    } finally { mutationLock.current = false; setSaving(false) }
  }
  // Review owns both save intents; acknowledging or navigating never saves.
  const completeHuntFeatures = (completed: ReadonlySet<string>) => persistWorkingTemplate('complete', completed)
  const saveDraft = () => persistWorkingTemplate('draft')
  const saveFeature = () => {
    if (lastFeatureStep && !featureGroupReady) return
    const completed = new Set([...featureDone, feature.id]); setFeatureDone(completed)
    if (!lastFeatureStep) selectFeature(features.findIndex(item => item.id === featureGroup[featurePosition + 1]))
    else if (featureGroup === checkpointStepIds) {
      selectFeature(features.findIndex(item => item.id === advancedStepIds[0]))
      queueMicrotask(() => { featureHeading.current?.focus(); featureHeading.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }) })
    } else {
      setSection('review')
      queueMicrotask(() => document.getElementById('creator-review-heading')?.focus())
    }
    setTested(false)
  }
  const reviewLocalFeature = (id: string) => {
    setSection('checkpoints')
    if (id === 'positions' || id === 'final') {
      selectFeature(0)
      requestAnimationFrame(() => { const section = document.getElementById('checkpoint-positions'); section?.focus(); section?.scrollIntoView({ behavior: 'smooth' }) })
      return
    }
    selectFeature(features.findIndex(item => item.id === id))
    queueMicrotask(() => { featureHeading.current?.focus(); featureHeading.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) })
  }
  const validateLocal = async () => {
    if (mutationLock.current || validating) return
    if (citySearchPending) { setLocalityError('Choose a city from the search results before validating.'); return }
    mutationLock.current = true; setValidating(true); setLocalValidationAttempted(true); setValidatedLocal(''); setLocalityError('')
    const sequence = readSequence.current
    try {
      const binding = localityChange !== undefined ? 'Save your locality selection before validating for submission.'
        : !persisted?.localityId || !persisted.localitySnapshot ? localBindingValidation(persisted?.localityId, persisted?.localitySnapshot)
        : localBindingValidation(persisted.localityId, persisted.localitySnapshot, await geographyApi.get(persisted.localityId))
      if (sequence !== readSequence.current) return
      setLocalityError(binding)
      if (!binding && !Object.values(localErrors).some(Boolean)) setValidatedLocal(localIdentity)
    } catch (reason) {
      if (sequence === readSequence.current) setLocalityError(creatorTemplateError(reason, 'load'))
    } finally { mutationLock.current = false; setValidating(false) }
  }
  const submit = async () => {
    if (challengeSubmissionBlocked || !persisted || !templateContentEqual(creatorTemplateContent, persisted.content)) { setSubmitError(submissionExplanation); return }
    if ((local && !localValid) || !persisted || mutationLock.current || saving || submitting || (classified && (localityChange !== undefined || conflict || persisted.status !== 'draft' || !templateContentEqual(creatorTemplateContent, persisted.content)))) return
    const validation = finishPointValidation(persisted.content.configuration, !universal) || gameplayValidation(persisted.content, true) || validateCustomExercises(persisted.content).map(issue => `${issue.path}: ${issue.message}`).join('\n')
    if (validation) { setSubmitError(validation); return }
    if (detailErrorText(detailErrors)) { setSubmitError(`Correct the Template details before submitting: ${detailErrorText(detailErrors)}`); return }
    const sequence = readSequence.current
    mutationLock.current = true
    setSubmitting(true); setSubmitError('')
    try {
      if (classified) {
        const latest = await creatorTemplatesApi.get(persisted.key)
        if (sequence !== readSequence.current) return
        if (latest.status !== 'draft' || !sameTemplateState(latest, persisted)) { setConflict(true); setSubmitError('The saved version changed or has already been submitted. Reopen its current state before submitting.'); return }
      }
      if (local) {
        const place = persisted.localityId ? await geographyApi.get(persisted.localityId) : undefined
        if (sequence !== readSequence.current) return
        const binding = localBindingValidation(persisted.localityId, persisted.localitySnapshot, place)
        if (binding) { setLocalityError(binding); setValidatedLocal(''); return }
      }
      // Persistence and submission are distinct; only the exact latest persisted version is submitted.
      const result = await creatorTemplatesApi.submit(persisted.key, persisted.version)
      if (sequence === readSequence.current) setPersisted(result)
    } catch (reason) {
      if (sequence !== readSequence.current) return
      const bindingError = local ? localContractError(reason) : ''
      if (bindingError) { setLocalityError(bindingError); setValidatedLocal(''); return }
      if (classified && (!(reason instanceof ApiError) || reason.status === null || reason.status === 409 || reason.status >= 500)) setConflict(true)
      setSubmitError(universal && reason instanceof ApiError && reason.status === 400 ? 'The saved Universal content was rejected. Check supported activities, checkpoint numbering and FinishPoint gameplay; save corrections before retrying.' : creatorTemplateError(reason, 'submit'))
    } finally { mutationLock.current = false; setSubmitting(false) }
  }
  if (loadingTemplate) return <Shell><p>Loading persisted Creator Template…</p></Shell>
  if (loadError) return <Shell><div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 font-bold text-red-900">{loadError}<Link className="ml-3 underline" to="/creator">Return to Creator Studio</Link></div></Shell>
  if (persisted && persisted.status !== 'draft' && !canReviseTemplate(persisted)) return <Shell><Link className="text-sm font-bold text-slate-500" to="/creator">← Creator Studio</Link><section className={`mt-8 rounded-2xl border p-7 ${persisted.status === 'submitted' ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}><p className="text-xs font-bold uppercase">{persisted.status === 'submitted' ? `Version ${persisted.version} submitted for Admin review` : persisted.status === 'approved' ? `Version ${persisted.version} approved` : 'Changes requested'}</p><h1 className="mt-2 text-3xl font-bold">{persisted.content.displayName}</h1><TemplateReadContext template={persisted} />{local && <LocalGeographySelector savedId={persisted.localityId} snapshot={persisted.localitySnapshot} value={undefined} onChange={() => {}} disabled />}<p className="mt-3">{persisted.status === 'changes_requested' ? 'Admin requested changes. This Template cannot be revised in its current state.' : 'This Template is read-only in its current review stage.'}</p><Link className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-emerald-500 px-5 font-bold" to="/creator">Return to Creator Studio</Link></section></Shell>
  return <><div hidden={!!previewContent}><Shell><Link className="text-sm font-bold text-slate-500" to="/creator">← Creator Studio</Link><div className="mt-6"><p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">{universal ? 'Universal Template' : local ? 'Local Template' : 'Template Builder'} · {persisted?.status === 'approved' ? 'Approved · New edits need review' : persisted?.status === 'changes_requested' ? 'Changes requested' : 'Draft'} · Version {persisted?.version ?? 1}</p><h1 className="mt-2 text-4xl font-bold">Build a reusable Hunt</h1><p className="mt-3 max-w-3xl text-slate-600">{universal ? 'Create reusable stories and challenges without a fixed country, locality or route.' : local ? 'Configure your Local draft, then save. Review its real locations and route before independent Admin approval.' : 'Create the complete participant experience and review its fixed route. Organizers receive these defaults in Set the Hunt.'}</p></div>{(customRequestId || customLinkNotice) && <section aria-label="Custom Hunt request" className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4 text-sm text-violet-950"><p className="font-bold">Custom Hunt request{customBrief?.organizationName ? ` · ${customBrief.organizationName}` : ''}{customBrief?.city ? ` · ${customBrief.city}` : ''}</p>{customBrief && <><p className="mt-1 text-xs">{customBrief.preferredDate ? `Preferred ${customBrief.preferredDate}` : ''}{customBrief.participantCount ? ` · ${customBrief.participantCount} participants` : ''}</p><p className="mt-2 whitespace-pre-wrap">{customBrief.details}</p></>}{customLinkNotice ? <p role="status" className="mt-2 font-bold">{customLinkNotice}</p> : <p className="mt-2">This template will be linked to the request when you first save it.</p>}</section>}
    <div role="navigation" aria-label="Creator sections" className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">{([['setup', 'Template Setup'], ['checkpoints', 'Checkpoints & Challenges'], ['advanced', 'Advanced'], ['review', 'Review & Submit']] as const).map(([id, label]) => <button key={id} type="button" aria-controls={id === 'setup' ? 'creator-setup template-setup' : id === 'advanced' ? 'creator-checkpoints creator-advanced' : `creator-${id}`}  aria-current={section === id ? 'page' : undefined} aria-expanded={id === 'advanced' ? section === 'advanced' : undefined} disabled={id !== 'setup' && !builderAccessible} onClick={() => openSection(id === 'advanced' && section === id ? 'setup' : id)} className={`min-h-12 min-w-0 rounded-xl border px-3 py-2 text-left font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-40 ${section === id ? 'border-emerald-600 bg-emerald-50' : 'border-slate-300 bg-white'}`}>{label}</button>)}</div>
    <div id="creator-setup" hidden={section !== 'setup'}>
    {classified && <fieldset disabled={saving || submitting || validating} className="min-w-0 border-0 p-0"><HuntSetup local={local} savedId={persisted?.localityId} snapshot={persisted?.localitySnapshot} value={localityChange} onChange={value => { setLocalityChange(value); setLocalityError('') }} onSelect={changeCity} onSearchPendingChange={setCitySearchPending} beforeChange={confirmCityChange} error={setupError || localityError} cityUnavailable={!!city && (!Number.isFinite(city.latitude) || Math.abs(city.latitude) > 90 || !Number.isFinite(city.longitude) || Math.abs(city.longitude) > 180)} onRetryCity={async () => {
      if (!effectiveLocality) return
      try { const place = await geographyApi.get(effectiveLocality); if (place.id !== effectiveLocality) throw new Error('Wrong city'); if (localitySelectionRef.current === effectiveLocality) changeCity(place) }
      catch { setSetupError('The city location could not be loaded. Your selection is kept. Please retry.') }
    }} onContinue={() => {
      // TEMPORARY prototype: navigation does not require canonical geography.
      // Save/submission retain authoritative locality and geographic validation.
      setSetupError(''); setSetupContinuation(value => value + 1)
    }} /></fieldset>}
    </div>

    {!universal && <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600"><summary className="min-h-11 cursor-pointer py-3 font-bold">Before placing checkpoints</summary><p>This geographic draft requires geographic placement, pedestrian route inspection, crossing and accessibility review, and local physical verification. Safety checkboxes and point confirmations are temporary session reminders; they are not saved proof of field verification.</p></details>}
    <fieldset aria-label="Template builder" disabled={!builderAccessible} hidden={!builderAccessible} className="min-w-0 border-0 p-0">
    <fieldset disabled={saving || submitting || validating} className="min-w-0 border-0 p-0"><section hidden={section !== 'setup'} id="template-setup" className="mt-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase text-emerald-700">Block 1</p><h2 id="template-setup-heading" tabIndex={-1} className="mt-2 text-2xl font-bold">Template Setup</h2><p className="mt-1 text-sm text-slate-500">Event date, local contact and participant access remain Organizer settings.</p></div><Progress done={stepDone.size} total={steps.length} /></div><div className="mt-6 grid gap-5 lg:grid-cols-[250px_1fr]"><nav aria-label="Template Setup" className="grid gap-2 lg:block lg:space-y-2">{steps.map((name, index) => <button key={name} type="button" onClick={() => setStep(index)} className={`flex min-h-12 min-w-0 items-center justify-between rounded-xl border px-4 text-left text-sm font-bold lg:w-full ${step === index ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}><span>{index + 1}. {name}</span>{stepDone.has(index) && <span className="text-emerald-600">✓</span>}</button>)}</nav><article className="min-w-0 rounded-xl border border-slate-200 p-5"><p className="text-xs font-bold uppercase text-emerald-700">Step {step + 1} of {steps.length}</p><h3 className="mt-2 text-xl font-bold">{steps[step]}</h3><div className="mt-5 grid gap-4 sm:grid-cols-2">
      {step === 0 && <><label className="text-sm font-bold sm:col-span-2">Template name<input className={field} value={details.name} onChange={e => setDetails({ ...details, name: e.target.value })} /></label><label className="text-sm font-bold sm:col-span-2">Description<textarea className={`${field} min-h-24 py-3`} value={details.summary} onChange={e => setDetails({ ...details, summary: e.target.value })} /></label><label className="text-sm font-bold">Hunt Category<select className={field} value={details.category} onChange={e => setDetails({ ...details, category: e.target.value })}>{templateCategories.map(category => <option key={category}>{category}</option>)}</select></label><AgeRangeField value={details.age} onChange={age => setDetails(current => ({ ...current, age }))} error={detailErrors.age} /><DurationField value={details.duration} onChange={duration => setDetails(current => ({ ...current, duration }))} error={detailErrors.duration} /><label className="text-sm font-bold">Language<select className={field} value={details.language} onChange={e => setDetails({ ...details, language: e.target.value })}><option>English</option><option>Romanian</option><option>Hungarian</option></select></label><label className="text-sm font-bold sm:col-span-2">Difficulty<select className={field} value={details.difficulty} onChange={e => setDetails({ ...details, difficulty: e.target.value })}><option>Easy</option><option>Medium</option><option>Advanced</option><option>Organizer sets</option></select></label></>}
      {step === 1 && <><label className="text-sm font-bold sm:col-span-2">Supported format<select className={field} value={details.format} 
      // onChange={e => setDetails({ ...details, format: e.target.value })}
      onChange={e => {
        const nextFormat = e.target.value

        // If Team Challenge is currently selected, move to Personal
        // before removing the Team Challenge feature.
        if (
          nextFormat === 'Single Hunters' &&
          features[featureIndex]?.id === 'team'
        ) {
          const personalIndex = features.findIndex(
            item => item.id === 'personal'
          )

          if (personalIndex >= 0) {
            setFeatureIndex(personalIndex)
          }
        }

        setDetails(current => ({
          ...current,
          format: nextFormat
        }))
      }}
      >
        {!templateFormats.includes(details.format as typeof templateFormats[number]) && <option value={details.format}>{details.format || 'Choose format'}</option>}{templateFormats.map(item => <option key={item}>{item}</option>)}</select></label><ParticipantRangeField value={details.participants} onChange={participants => setDetails(current => ({ ...current, participants }))} error={detailErrors.participants} /><TeamSizeField format={details.format} participants={details.participants} value={details.teamSize} onChange={teamSize => setDetails(current => ({ ...current, teamSize }))} error={detailErrors.teamSize} /><label className="text-sm font-bold sm:col-span-2">Environment and accessibility<input className={field} value={details.environment} onChange={e => setDetails({ ...details, environment: e.target.value })} /></label><label className="text-sm font-bold sm:col-span-2">Required equipment<input className={field} value={details.equipment} onChange={e => setDetails({ ...details, equipment: e.target.value })} /></label><div className="rounded-xl bg-slate-50 p-4 text-sm sm:col-span-2"><strong>Platform scoring</strong><p className="mt-1 text-slate-500">Creators define answers and measurable events. All Hunts use Tedixhunt’s common scoring rules.</p></div></>}
      {step === 2 && <><label className="text-sm font-bold">Hunt theme<select className={field} value={details.theme} onChange={e => setDetails({ ...details, theme: e.target.value })}>{!['Smart Theme (Signal)', 'City Secrets Theme', 'Ho Ho Theme (Christmas)', 'Scary Theme (Halloween)'].includes(details.theme) && <option>{details.theme}</option>}<option>Smart Theme (Signal)</option><option>City Secrets Theme</option><option>Ho Ho Theme (Christmas)</option><option>Scary Theme (Halloween)</option></select></label>{missionStoryFields(mission).map(([key, text]) => <label key={key} className="text-sm font-bold sm:col-span-2">Mission {key}<textarea className={`${field} min-h-20 py-3`} value={text} onChange={e => setMission(current => editMissionStory(current, key, e.target.value))} /></label>)}<label className="text-sm font-bold sm:col-span-2">Participant briefing<textarea className={`${field} min-h-24 py-3`} value={details.briefing} onChange={e => setDetails({ ...details, briefing: e.target.value })} /></label><div className="rounded-xl bg-[#031b14] p-5 text-white sm:col-span-2"><p className="text-xs font-bold uppercase tracking-widest text-emerald-300">Mission preview</p><h4 className="mt-3 text-2xl font-bold">{missionStoryFields(mission).find(([key]) => key === 'name')?.[1] ?? ''}</h4><p className="mt-2 text-sm text-slate-200">{missionStoryFields(mission).find(([key]) => key === 'briefing')?.[1] ?? details.briefing}</p></div></>}
      {step === 3 && <div className="sm:col-span-2"><p>Template status is read-only. Review status and version information in Review &amp; Submit.</p><button type="button" className="min-h-12 font-bold underline" onClick={() => openSection('review')}>Review Template status</button></div>}
    </div><div className="mt-6 flex justify-between border-t border-slate-100 pt-5"><button type="button" disabled={step === 0} onClick={() => setStep(step - 1)} className="min-h-12 rounded-xl border border-slate-300 px-5 font-bold disabled:opacity-40">Previous</button><button type="button" disabled={step === steps.length - 1 && !setupReadyToLeave} onClick={saveStep} className="min-h-12 rounded-xl bg-emerald-500 px-6 font-bold disabled:bg-slate-300">{step === steps.length - 1 ? 'Continue to Checkpoints & Challenges' : 'Continue'}</button></div>{step === steps.length - 1 && !setupReadyToLeave && <p role="status" className="mt-3 text-right text-sm text-slate-600">{builderAccessible ? 'Complete every Template Setup step to continue.' : 'Choose the location in Hunt Setup and continue to the Template builder first.'}</p>}</article></div></section>

    {saveError && <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-900">{saveError} {classified ? 'Your working content is kept. Review the message before saving again.' : 'Your working content is still here; save from Review & Submit.'}</div>}
    <section id="creator-checkpoints" hidden={section !== 'checkpoints' && section !== 'advanced'} className="mt-8">{experiments.length > 0 && <details className="mb-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700"><summary className="min-h-11 cursor-pointer font-bold">Challenge drafts ({experiments.length})</summary><p>{persistenceExplanation}</p><ul className="mt-3 space-y-2">{experiments.map(([key, draft]) => <li key={key} className="flex flex-wrap items-center justify-between gap-2"><span>{experimentLabel(key)} · {selectedAssignment(draft) === 'predefined' ? 'predefined selected; custom retained' : 'custom selected'}</span><button type="button" className="min-h-11 font-bold underline" aria-label={`Discard unsaved draft: ${experimentLabel(key)}`} onClick={() => discardSlotDraft(key)}>Discard unsaved draft</button></li>)}</ul>{challengeSubmissionBlocked && <p className="mt-3 font-bold">{submissionExplanation}</p>}</details>}<div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase text-emerald-700">Block 2</p><h2 className="mt-2 text-2xl font-bold">{section === 'advanced' ? 'Advanced' : 'Checkpoints & Challenges'}</h2><p className="mt-1 text-sm text-slate-500">Build the approved defaults checkpoint by checkpoint. Acknowledgements are session reminders. Reopened Templates restore historical acknowledgements; validation still checks their content.</p></div><Progress done={featureDone.size} total={features.length} /></div><div className="mt-5 grid gap-5 lg:grid-cols-[280px_1fr]"><nav aria-label="Hunt Features" className="grid gap-2 lg:block lg:space-y-2">{features.map((item, index) => <button hidden={advancedIds.has(item.id) !== (section === 'advanced')} key={item.id} type="button" aria-current={featureIndex === index ? 'true' : undefined} onClick={() => selectFeature(index)} className={`flex min-h-12 min-w-0 items-center justify-between rounded-xl border bg-white px-4 text-left text-sm font-bold lg:w-full ${featureIndex === index ? 'border-emerald-500 bg-emerald-50' : ''}`}><span><span className="mr-2 text-slate-400">{(advancedIds.has(item.id) ? advancedStepIds : checkpointStepIds).indexOf(item.id) + 1}.</span>{item.id === 'rewards' ? 'Special Awards' : item.name}</span>{featureDone.has(item.id) && <span className="text-emerald-600">✓</span>}</button>)}</nav><div className="min-w-0">{features.map((feature, index) => {
      if (!visitedFeatures.has(index)) return null
      const template = feature.templates[selections[feature.id] ?? 0] ?? feature.templates[0]
      const mode = componentModes[feature.id] ?? 'existing'
      return <article key={feature.id} hidden={featureIndex !== index} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-bold uppercase text-emerald-700">Step {(advancedIds.has(feature.id) ? advancedStepIds : checkpointStepIds).indexOf(feature.id) + 1} of {(advancedIds.has(feature.id) ? advancedStepIds : checkpointStepIds).length}</p><h3 ref={featureIndex === index ? featureHeading : undefined} tabIndex={-1} className="mt-2 text-2xl font-bold">{feature.id === 'rewards' ? 'Special Awards' : feature.name}</h3>{local && localValidationAttempted && <div className="mt-3 text-sm font-bold text-amber-800" role="status">{feature.id === 'count' ? localErrors.count : checkpointFeatures.has(feature.id) ? localErrors.gameplay : ''}</div>}{feature.id === 'count' ? <>{local && !setupReady && <p className="mt-4 text-sm">Choose a country and city in <a className="font-bold underline" onClick={() => openSection('setup')} href="#local-geography">Hunt Setup</a> before saving or submitting Local geography. You can position checkpoints using provisional Cluj map context.</p>}<CheckpointCountEditor count={checkpointCount} onChange={count => { if (count < checkpointCount && !window.confirm('Reducing the checkpoint count removes checkpoint positions and assignments beyond the new count. Their unsaved custom drafts will stay in this session until explicitly discarded. Continue?')) return; const drafts = resizeCheckpointDrafts(checkpointDrafts, count, normalCheckpointNames(count, challengeContext.mode === 'legacy' ? 'legacy' : 'modern')); setCheckpointCount(count); setGameplayEdited(true); setCheckpointDrafts(drafts); setNormalGameplay(current => Array.from({ length: count }, (_, index) => current[index] ?? {})); setTemplateConfiguration(current => ({ ...current, ...buildGeographyConfiguration(count, drafts) })); setVerifiedPositions(new Set()); setRouteSafe(false); setTested(false) }} />{!universal && builderAccessible && <section id="checkpoint-positions" tabIndex={-1} className="mt-8 border-t border-slate-200 pt-6"><h3 className="text-2xl font-bold">Checkpoint Positions</h3><RouteEditor provisionalCluj={provisionalClujMap} active={section === 'checkpoints' && featureIndex === index && !previewContent} city={city} cameraMemory={mapCamera} cityCameraRequest={cityCameraRequest} drafts={checkpointDrafts} onArrivalNotesChange={(number, notes) => { setArrivalNotes(current => ({ ...current, [number]: notes })); setTested(false) }} templateName={creatorTemplateContent.displayName} finishDraft={finishPointDraft} onFinishChange={point => { setFinishPointEdited(true); setFinishPointDraft(point); setTested(false) }} savedConfiguration={persisted?.content.configuration} proposal={readRouteProposal(creatorTemplateContent.routeResearch)} verified={verifiedPositions} safety={routeSafety} onDraftsChange={setCheckpointDrafts} onVerifiedChange={setVerifiedPositions} onSafetyChange={setRouteSafety} onConfigurationChange={configuration => setTemplateConfiguration(current => ({ ...current, ...configuration }))} /><button type="button" aria-expanded={finishLocationOpen} className="mt-4 min-h-12 font-bold underline" onClick={() => setFinishLocationOpen(value => !value)}>FinishPoint location details</button>{finishLocationOpen && <FinishPointEditor proposal={readRouteProposal(creatorTemplateContent.routeResearch)} draft={finishPointDraft} onChange={point => { setFinishPointEdited(true); setFinishPointDraft(point); setTested(false) }} />}{localValidationAttempted && <div role="status"><p>{localErrors.positions}</p><p>{localErrors.finish}</p></div>}</section>}</> : checkpointFeatures.has(feature.id) ? <CheckpointEditor context={challengeContext} drafts={challengeDrafts} onDraftsChange={setChallengeDrafts} names={checkpointDrafts.map(point => point.name)} checkpointCount={checkpointCount} featureId={feature.id} gameplay={normalGameplay} terminal={terminalGameplay} onTerminalChange={value => { setTerminalGameplay(value); setGameplayEdited(true); setTested(false) }} onChange={value => { setNormalGameplay(value); setGameplayEdited(true); setTested(false) }} /> : feature.id === 'rewards' ? <><p className="mt-3 text-sm text-amber-900">Special Award proposals are not saved with this Template yet.</p><RewardBoundary /></> : <><div className="mt-5 flex rounded-xl bg-slate-100 p-1"><button type="button" onClick={() => setComponentModes(current => ({ ...current, [feature.id]: 'existing' }))} className={`min-h-10 flex-1 rounded-lg text-sm font-bold ${mode === 'existing' ? 'bg-white shadow' : ''}`}>Use Signal default</button><button type="button" onClick={() => setComponentModes(current => ({ ...current, [feature.id]: 'new' }))} className={`min-h-10 flex-1 rounded-lg text-sm font-bold ${mode === 'new' ? 'bg-white shadow' : ''}`}>Create new</button></div>{mode === 'existing' ? <label className="mt-5 block text-sm font-bold">Approved component<select className={field} value={selections[feature.id] ?? 0} onChange={e => setSelections({ ...selections, [feature.id]: Number(e.target.value) })}>{feature.templates.map((item, index) => <option key={item.name} value={index}>{item.name}</option>)}</select></label> : <div className="mt-5 grid gap-4"><p className="text-sm text-amber-900">Prototype fields are not saved with this Template.</p><label className="text-sm font-bold">Component name<input className={field} placeholder={`New ${feature.name}`} /></label><label className="text-sm font-bold">Participant behavior<textarea className={`${field} min-h-24 py-3`} /></label></div>}<div className="mt-5 grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase text-slate-400">Creator note</p><p className="mt-2 text-sm">{template.note}</p></div><div className="rounded-xl bg-[#031b14] p-4 text-white"><p className="text-xs font-bold uppercase text-emerald-300">Participant preview</p><p className="mt-3 text-lg font-bold">{mode === 'existing' ? template.name : `New ${feature.name}`}</p><p className="mt-2 text-sm text-slate-200">{template.example}</p></div></div></>}</article>
    })}<div className="mt-6 flex justify-between border-t border-slate-100 pt-5"><button type="button" disabled={featurePosition === 0} onClick={() => selectFeature(features.findIndex(item => item.id === featureGroup[featurePosition - 1]))} className="min-h-12 rounded-xl border border-slate-300 px-5 font-bold disabled:opacity-40">Previous</button><button type="button" disabled={saving || lastFeatureStep && !featureGroupReady} onClick={saveFeature} className="min-h-12 rounded-xl bg-emerald-500 px-6 font-bold disabled:bg-slate-300">{!lastFeatureStep ? 'Continue' : featureGroup === checkpointStepIds ? 'Continue to Advanced' : 'Continue to Review & Submit'}</button></div>{lastFeatureStep && !featureGroupReady && <p role="status" className="mt-3 text-right text-sm text-slate-600">Complete every {featureGroup === checkpointStepIds ? 'Checkpoints & Challenges' : 'Advanced'} step to continue.</p>}</div></div></section>
    <div id="creator-advanced" hidden={section !== 'advanced'}><GameplayScoring scoring={creatorTemplateContent.scoring} /></div>
    </fieldset>
    {sessionOnlyWork && <p className="mt-4 text-sm text-amber-900">Other exercise drafts remain in this session and will be lost when you leave.</p>}
    {unsaved && <p role="status" className="mt-4 text-sm font-bold">Unsaved Template changes</p>}
    {exerciseAssignments.errors.length > 0 && <div role="alert" className="mt-4 whitespace-pre-wrap text-sm text-red-900">{exerciseAssignments.errors.join('\n')}</div>}
    {saveNotice && <p role="status" className="mt-4 rounded-xl bg-indigo-50 p-4 text-sm">{saveNotice}</p>}
    <section hidden={section !== 'review'} id="creator-review" className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 id="creator-review-heading" tabIndex={-1} className="mt-2 text-2xl font-bold">Review &amp; Submit</h2>{uncoveredPoints.length > 0 && <p role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">No Personal or Team challenge yet: {uncoveredPoints.join(', ')}. Participants would reach these points with nothing to solve. Add a challenge in Checkpoints &amp; Challenges.</p>}    {persisted && classified && <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4"><TemplateReadContext template={persisted} />{canReviseTemplate(persisted) && <p className="mt-3 text-sm">Save your revision as a new draft, then submit it for a separate Admin decision. Previous approval stays with the reviewed version.</p>}</div>}{<div className="sm:col-span-2"><div className="rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-xs font-bold uppercase text-amber-800">Current status</p><p className="mt-2 text-xl font-bold">{persisted?.status === 'approved' ? 'Approved · New edits need review' : persisted?.status === 'changes_requested' ? 'Changes requested' : 'Draft'} · Version {persisted?.version ?? 1}</p><p className="mt-2 text-sm">Editable until submitted for Admin review.</p></div><div className="mt-4 grid gap-3 sm:grid-cols-3 text-sm"><div className="rounded-xl bg-slate-50 p-4"><strong>Submitted</strong><p className="mt-1 text-slate-500">Version locked</p></div><div className="rounded-xl bg-slate-50 p-4"><strong>Changes requested</strong><p className="mt-1 text-slate-500">{classified ? 'Save a new draft, then submit it for review' : 'Revision unavailable for this legacy Template'}</p></div><div className="rounded-xl bg-slate-50 p-4"><strong>Approved</strong><p className="mt-1 text-slate-500">{universal ? 'Independent review publishes the approved version to the Universal Library' : local ? 'Requires independent Local review; Organizer availability remains gated' : 'Available in Set the Hunt'}</p></div></div></div>}{!classified && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4"><h3 className="font-bold">Legacy compatibility acknowledgements</h3><p className="mt-2 text-sm">Advanced editing is optional. Legacy Templates still require explicit acknowledgement of each existing feature and Template status. These checks do not validate content or save changes.</p>{features.filter(item => advancedIds.has(item.id)).map(item => <label key={item.id} className="mt-2 flex min-h-12 items-center gap-3"><input type="checkbox" checked={featureDone.has(item.id)} onChange={event => { setFeatureDone(current => { const next = new Set(current); if (event.target.checked) next.add(item.id); else next.delete(item.id); return next }); setTested(false) }} />{item.id === 'rewards' ? 'Special Awards' : item.name}</label>)}<label className="mt-2 flex min-h-12 items-center gap-3"><input type="checkbox" checked={stepDone.has(3)} onChange={event => { setStepDone(current => { const next = new Set(current); if (event.target.checked) next.add(3); else next.delete(3); return next }); setTested(false) }} />Template status reviewed</label><button type="button" disabled={saving || submitting || validating || !allInfo || !allFeatures || !routeSafe} onClick={() => void completeHuntFeatures(featureDone)} className="mt-3 min-h-12 rounded-xl border px-4 font-bold disabled:opacity-40">Save completed Template</button></div>}
    <button type="button" disabled={saving || submitting || validating || uncertain || conflict} onClick={() => void saveDraft()} className="mt-6 min-h-12 rounded-xl border border-emerald-500 px-5 font-bold">{saving ? 'Saving Template…' : 'Save draft'}</button>
    {conflict && <button type="button" onClick={() => { if (templateKey) setReload(value => value + 1); else if (persisted) { setLoadingTemplate(true); creatorTemplatesApi.get(persisted.key).then(hydrateRecord).catch(reason => setLoadError(creatorTemplateError(reason, 'load'))).finally(() => setLoadingTemplate(false)) } setSaveError('') }} className="ml-3 min-h-12 rounded-xl border px-4 font-bold">Reopen saved version (discard edits)</button>}
    {uncertain && <Link to="/creator" className="ml-3 inline-flex min-h-12 items-center font-bold underline">Check My Templates</Link>}
<p className="mt-1 text-sm text-slate-500">Validate the complete participant journey before asking Admin to approve this version.</p>{!universal && section === 'review' && <WalkingRouteInspection configuration={creatorTemplateContent.configuration} />}<div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{(classified ? [['Latest version saved', !!persisted && templateContentEqual(creatorTemplateContent, persisted.content)], ['Gameplay valid', !finishError], ...(local ? [['Local content validated', localValid] as const] : [])] as const : checks).map(([label, done]) => <div key={label} className={`rounded-xl border p-3 text-sm font-bold ${done ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-500'}`}><span className="mr-2">{done ? '✓' : '○'}</span>{label}</div>)}</div><div className="mt-5 grid gap-3 sm:grid-cols-3"><button ref={previewTrigger} type="button" onClick={() => { setPreviewContent(structuredClone(creatorTemplateContent)); setPreviewed(true); setTested(false) }} className={`min-h-14 rounded-xl border px-4 font-bold ${previewed ? 'border-emerald-400 bg-emerald-50' : 'border-slate-300 bg-white'}`}>{previewed ? '✓ Journey previewed' : 'Preview journey'}</button><button type="button" disabled={validating || saving || submitting || (local ? false : universal ? !!finishError : !allInfo || !allFeatures || !routeSafe || !previewed || !!finishError)} onClick={() => { if (local) void validateLocal(); else setTested(true) }} className={`min-h-14 rounded-xl px-4 font-bold disabled:bg-slate-300 ${(local ? localValid : tested) ? 'border border-emerald-400 bg-emerald-50 text-emerald-900' : 'bg-slate-950 text-white'}`}>{validating ? 'Validating…' : (local ? localValid : tested) ? '✓ Validation passed' : 'Run template validation'}</button><button type="button" disabled={validating || !ready || !persisted || saving || submitting || conflict || localityChange !== undefined || (classified && persisted.status !== 'draft') || !templateContentEqual(creatorTemplateContent, persisted.content)} onClick={submit} className="min-h-14 rounded-xl bg-emerald-500 px-4 font-bold disabled:bg-slate-300">{submitting ? 'Submitting…' : 'Submit for Approval'}</button></div>{!local && finishError && <p role="status" className="mt-4 text-sm font-bold text-amber-800">{finishError}</p>}{local && localValidationAttempted && (!localValid || Object.values(localErrors).some(Boolean)) && <div className="mt-4 text-sm"><p>Review the highlighted sections, save your changes, then run validation again.</p><div className="flex flex-wrap gap-3">{localErrors.count && <button type="button" className="min-h-12 font-bold underline" onClick={() => reviewLocalFeature('count')}>Review checkpoint count</button>}{localErrors.positions && <button type="button" className="min-h-12 font-bold underline" onClick={() => reviewLocalFeature('positions')}>Review checkpoint positions</button>}{localErrors.finish && <button type="button" className="min-h-12 font-bold underline" onClick={() => reviewLocalFeature('final')}>Review FinishPoint</button>}{localErrors.gameplay && <button type="button" className="min-h-12 font-bold underline" onClick={() => reviewLocalFeature('personal')}>Review checkpoint gameplay</button>}{localityError && <a className="inline-flex min-h-12 items-center font-bold underline" onClick={() => openSection('setup')} href="#local-geography">Review locality</a>}</div></div>}{submitError && <p role="alert" className="mt-4 text-sm font-bold text-red-700">{submitError}</p>}{(!ready || !persisted || (persisted && !templateContentEqual(creatorTemplateContent, persisted.content))) && <p className="mt-4 text-sm font-bold text-slate-500">{classified ? 'Save your changes before submitting the exact saved version. Approval is a separate Admin decision.' : 'Complete and save every readiness item before submitting the latest persisted version.'}</p>}</section>
  </fieldset></Shell></div>{previewContent && <ParticipantPreview content={previewContent} onExit={() => { setPreviewContent(null); queueMicrotask(() => previewTrigger.current?.focus()) }} />}</>
}
