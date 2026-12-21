import { useState, useEffect } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import type { WorkoutLocation } from '../store/authStore'
import { DEFAULT_EQUIPMENT_BY_LOCATION } from '../store/authStore'
import { useSessionStore } from '../store/sessionStore'
import { WodList } from '../components/workout/WodList'
import { TodaysWod } from '../components/home/TodaysWod'
import { WodDetail } from '../components/workout/WodDetail'
import { TimerView } from '../components/workout/TimerView'
import { KraftTimerView } from '../components/workout/KraftTimerView'
import { WodHistoryList } from '../components/workout/WodHistoryList'
import { FreeTimerWizard, type KraftConfig, type TimerInitConfig, type WizardInitialValues } from '../components/workout/FreeTimerWizard'
import { WarmupTimer, type WarmupRoutineId } from '../components/workout/WarmupTimer'
import { WorkoutCountdown } from '../components/shared/WorkoutCountdown'
import { useCustomWorkouts } from '../hooks/useCustomWorkouts'
import { type CustomWorkout, type WizardExercise } from '../lib/customWorkouts'
import { type TimerMode } from '../lib/timerLabels'
import { isChained, isWorkBlock, savedSessionHome, seedFromBlock, sessionHome, type WorkoutBlock } from '../lib/workoutBlocks'
import { BlockSession } from '../components/workout/BlockSession'
import { SessionImportSheet, type SessionImportDraft } from '../components/workout/SessionImportSheet'
import { useToast } from '../hooks/useToast'

type Tab = 'wods' | 'timer' | 'history'

type SessionDraft = {
  source: 'import' | 'wizard'
  name: string
  blocks: WorkoutBlock[]
  wizardSeed?: WizardInitialValues
  /** Import was also written to custom_workouts. Leave goes to that list, not the sheet. */
  saved?: boolean
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'wods',    label: 'WODs' },
  { id: 'timer',   label: 'Timer' },
  { id: 'history', label: 'History' },
]

const LOCATIONS: { id: WorkoutLocation; label: string; emoji: string }[] = [
  { id: 'home',       label: 'Home',       emoji: '🏠' },
  { id: 'gym',        label: 'Gym',        emoji: '🏋️' },
  { id: 'bodyweight', label: 'Bodyweight', emoji: '🤸' },
  { id: 'outdoor',    label: 'Outdoor',    emoji: '🌲' },
]

const LOCATION_STORAGE_KEY = 'carveout_workout_location'

function getSavedLocation(): WorkoutLocation | null {
  try {
    const v = localStorage.getItem(LOCATION_STORAGE_KEY)
    if (v && ['home', 'gym', 'bodyweight', 'outdoor'].includes(v)) return v as WorkoutLocation
  } catch {}
  return null
}

type TimerConfig = {
  mode: TimerMode; minutes: number
  kraftConfig?: KraftConfig; exercises?: WizardExercise[]; workoutName?: string
  adHocLog?: boolean
  tabataWork?: number; tabataRest?: number; tabataRounds?: number
  emomInterval?: number; emomRounds?: number
  scheme?: string
  blocks?: WorkoutBlock[]
  /** Play blocks even when there is only one part. Used by the JSON import. */
  runBlocks?: boolean
}

export function WorkoutPage() {
  const { wodName }    = useParams<{ wodName: string }>()
  const navigate       = useNavigate()
  const routerLocation = useLocation()
  const isSessionActive = useSessionStore((s) => s.isSessionActive)

  const [tab, setTab]                     = useState<Tab>('wods')
  const [location, setLocation]           = useState<WorkoutLocation | null>(getSavedLocation())
  const [wizardOpen, setWizardOpen]       = useState(false)
  const [adhocPreset, setAdhocPreset]     = useState<WizardInitialValues | null>(null)
  const [adhocKey, setAdhocKey]           = useState(0)
  const [adhocOpen, setAdhocOpen]         = useState(false)
  const [equipmentSpecified, setEquipmentSpecified] = useState(false)
  const [clearEquipmentTick, setClearEquipmentTick] = useState(0)
  const [timerConfig, setTimerConfig]     = useState<TimerConfig | null>(null)
  const [timerKey, setTimerKey]           = useState(0)
  const [showWarmupTimer, setShowWarmupTimer] = useState(false)
  const [warmupRoutine, setWarmupRoutine] = useState<WarmupRoutineId>('standard')
  const [showWorkoutCountdown, setShowWorkoutCountdown] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [sessionDraft, setSessionDraft] = useState<SessionDraft | null>(null)
  const [importDraft, setImportDraft] = useState<SessionImportDraft | null>(null)
  const { data: savedWorkouts = [], addWorkout } = useCustomWorkouts()
  const myWorkouts = savedWorkouts.filter((workout) => savedSessionHome(workout) === 'workout')
  const toast = useToast()
  const silentMode = localStorage.getItem('carveout_silent_mode') === 'true'

  // When returning from WodDetail back to the list, always land on WODs tab
  useEffect(() => {
    if (!wodName) setTab('wods')
  }, [wodName])

  // Start a saved workout when navigated from CustomWorkoutsPage
  useEffect(() => {
    const sw = (routerLocation.state as { startWorkout?: CustomWorkout } | null)?.startWorkout
    if (sw) {
      handleStartSaved(sw)
      navigate('/workout', { replace: true, state: null })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleWizardStart(mode: TimerMode, minutes: number, withWarmup?: WarmupRoutineId | false, kraftConfig?: KraftConfig, exercises?: WizardExercise[], workoutName?: string, timerCfg?: TimerInitConfig) {
    if (workoutName) {
      addWorkout.mutate({
        id:        crypto.randomUUID(),
        name:      workoutName,
        mode,
        minutes,
        exercises: exercises ?? (kraftConfig?.exercises ?? []),
        createdAt: new Date().toISOString(),
        restBetweenSets:      kraftConfig?.restBetweenSets,
        restBetweenExercises: kraftConfig?.restBetweenExercises,
        tabataWork:   timerCfg?.tabataWork,
        tabataRest:   timerCfg?.tabataRest,
        tabataRounds: timerCfg?.tabataRounds,
        emomInterval: timerCfg?.emomInterval,
        emomRounds:   timerCfg?.emomRounds,
        scheme:       timerCfg?.scheme,
        blocks:       timerCfg?.blocks,
      })
    }
    if (timerCfg?.blocks && isChained(timerCfg.blocks)) {
      setSessionDraft({
        source: 'wizard',
        name: workoutName ?? '',
        blocks: timerCfg.blocks,
        wizardSeed: {
          name: workoutName,
          mode,
          minutes,
          exercises: exercises ?? kraftConfig?.exercises,
          restBetweenSets: kraftConfig?.restBetweenSets,
          restBetweenExercises: kraftConfig?.restBetweenExercises,
          tabataWork: timerCfg.tabataWork,
          tabataRest: timerCfg.tabataRest,
          tabataRounds: timerCfg.tabataRounds,
          emomInterval: timerCfg.emomInterval,
          emomRounds: timerCfg.emomRounds,
          scheme: timerCfg.scheme,
          blocks: timerCfg.blocks,
        },
      })
    } else {
      setSessionDraft(null)
    }
    setTimerConfig({ mode, minutes, kraftConfig, exercises, workoutName, adHocLog: true, ...timerCfg })
    setTimerKey((k) => k + 1)
    setTab('timer')
    if (withWarmup) {
      setWarmupRoutine(withWarmup)
      setShowWarmupTimer(true)
    }
  }

  function handleWizardSaveOnly(mode: TimerMode, minutes: number, kraftConfig: KraftConfig | undefined, exercises: WizardExercise[] | undefined, workoutName: string, timerCfg?: TimerInitConfig) {
    addWorkout.mutate({
      id:        crypto.randomUUID(),
      name:      workoutName,
      mode,
      minutes,
      exercises: exercises ?? (kraftConfig?.exercises ?? []),
      createdAt: new Date().toISOString(),
      restBetweenSets:      kraftConfig?.restBetweenSets,
      restBetweenExercises: kraftConfig?.restBetweenExercises,
      tabataWork:   timerCfg?.tabataWork,
      tabataRest:   timerCfg?.tabataRest,
      tabataRounds: timerCfg?.tabataRounds,
      emomInterval: timerCfg?.emomInterval,
      emomRounds:   timerCfg?.emomRounds,
      scheme:       timerCfg?.scheme,
      blocks:       timerCfg?.blocks,
    })
  }

  function handleAdhocStart(mode: TimerMode, minutes: number, withWarmup?: WarmupRoutineId | false, kraftConfig?: KraftConfig, exercises?: WizardExercise[], workoutName?: string, timerCfg?: TimerInitConfig) {
    if (timerCfg?.blocks && isChained(timerCfg.blocks)) {
      setSessionDraft({
        source: 'wizard',
        name: workoutName ?? '',
        blocks: timerCfg.blocks,
        wizardSeed: {
          name: workoutName,
          mode,
          minutes,
          exercises: exercises ?? kraftConfig?.exercises,
          restBetweenSets: kraftConfig?.restBetweenSets,
          restBetweenExercises: kraftConfig?.restBetweenExercises,
          tabataWork: timerCfg.tabataWork,
          tabataRest: timerCfg.tabataRest,
          tabataRounds: timerCfg.tabataRounds,
          emomInterval: timerCfg.emomInterval,
          emomRounds: timerCfg.emomRounds,
          scheme: timerCfg.scheme,
          blocks: timerCfg.blocks,
        },
      })
    } else {
      setSessionDraft(null)
    }
    setTimerConfig({ mode, minutes, kraftConfig, exercises, workoutName, adHocLog: true, ...timerCfg })
    setTimerKey((k) => k + 1)
    setTab('timer')
    if (withWarmup) {
      setWarmupRoutine(withWarmup)
      setShowWarmupTimer(true)
    }
  }

  function startBlocks(blocks: WorkoutBlock[], name: string, source: SessionDraft['source'] = 'import', saved = false) {
    setShowWarmupTimer(false)
    setShowWorkoutCountdown(false)
    setSessionDraft({ source, name, blocks, saved })
    setTimerConfig({
      mode: 'fortime',
      minutes: 0,
      blocks,
      workoutName: name,
      adHocLog: true,
      runBlocks: true,
    })
    setTimerKey((key) => key + 1)
    setTab('timer')
  }

  function handleImportStart(blocks: WorkoutBlock[], name: string, save: boolean) {
    if (save) {
      const first = blocks.find(isWorkBlock)
      const timed = first && first.kind !== 'flow' && first.kind !== 'pause' && first.kind !== 'breath' && first.kind !== 'meditation'
      const mode = timed ? first.kind : 'fortime'
      const exercises = first?.kind === 'flow'
        ? first.exercises.map((exercise) => ({
            id: exercise.id,
            name: exercise.name,
            note: exercise.note,
            detail: `${exercise.seconds}s`,
          }))
        : first && first.kind !== 'pause' && first.kind !== 'breath' && first.kind !== 'meditation'
          ? first.exercises
          : []
      const home = sessionHome(blocks)
      const place = home === 'meditation' ? 'Meditation' : home === 'stretching' ? 'Stretching' : 'Meine Workouts'
      addWorkout.mutate({
        id: crypto.randomUUID(),
        name,
        mode,
        minutes: 0,
        exercises,
        createdAt: new Date().toISOString(),
        blocks,
        directStart: true,
        home,
      })
      toast.success(`„${name}“ gesichert unter ${place}.`)
    }
    setImportOpen(false)
    setImportDraft(null)
    startBlocks(blocks, name, 'import', save)
  }

  function backToConfig() {
    const draft = sessionDraft
    setTimerConfig(null)
    setShowWarmupTimer(false)
    setShowWorkoutCountdown(false)
    if (!draft) return
    if (draft.source === 'import') {
      if (draft.saved) {
        const home = sessionHome(draft.blocks)
        setSessionDraft(null)
        setImportDraft(null)
        setImportOpen(false)
        if (home === 'meditation') navigate('/meditation')
        else if (home === 'stretching') navigate('/stretching')
        else navigate('/workout/custom')
        return
      }
      setImportDraft({ name: draft.name, blocks: draft.blocks })
      setImportOpen(true)
      return
    }
    setAdhocPreset(draft.wizardSeed ?? {
      name: draft.name,
      blocks: draft.blocks,
    })
    setAdhocKey((key) => key + 1)
    setAdhocOpen(true)
  }

  function handleStartSaved(w: CustomWorkout) {
    if (w.directStart && w.blocks && w.blocks.length > 0) {
      startBlocks(w.blocks, w.name, 'import')
      return
    }
    const first = w.blocks?.find(isWorkBlock)
    const seed = first ? seedFromBlock(first) : null
    setAdhocPreset({
      name: w.name,
      mode: seed?.mode ?? w.mode,
      minutes: seed?.minutes ?? w.minutes,
      exercises: seed?.exercises ?? w.exercises,
      scheme: seed?.scheme ?? w.scheme,
      restBetweenSets: seed?.restBetweenSets ?? w.restBetweenSets,
      restBetweenExercises: seed?.restBetweenExercises ?? w.restBetweenExercises,
      tabataWork: seed?.tabataWork ?? w.tabataWork,
      tabataRest: seed?.tabataRest ?? w.tabataRest,
      tabataRounds: seed?.tabataRounds ?? w.tabataRounds,
      emomInterval: seed?.emomInterval ?? w.emomInterval,
      emomRounds: seed?.emomRounds ?? w.emomRounds,
      blocks: w.blocks,
    })
    setAdhocKey((key) => key + 1)
    setAdhocOpen(true)
    setTab('timer')
  }

  function handleLocationSelect(loc: WorkoutLocation) {
    if (equipmentSpecified) setClearEquipmentTick((tick) => tick + 1)
    const next = location === loc ? null : loc
    setLocation(next)
    try {
      if (next) localStorage.setItem(LOCATION_STORAGE_KEY, next)
      else localStorage.removeItem(LOCATION_STORAGE_KEY)
    } catch {}
  }

  // No tile and no equipment search: the full visible catalog.
  // A tile keeps workouts that can be done there. The same workout can match several tiles.
  const effectiveLocation = equipmentSpecified ? null : location
  const equipmentForLocation = effectiveLocation
    ? DEFAULT_EQUIPMENT_BY_LOCATION[effectiveLocation]
    : undefined

  // If a WOD name is in the URL, show WodDetail instead of the list
  if (wodName) {
    return (
      <div className={`page-frame bg-[var(--color-bg)] px-4 ${isSessionActive ? 'h-full min-h-0 flex flex-col pt-2 pb-2' : 'min-h-full pt-10 pb-24'}`}>
        <WodDetail
          wodName={decodeURIComponent(wodName)}
          onBack={() => navigate('/workout')}
        />
      </div>
    )
  }

  return (
    <div className="page-frame min-h-full bg-[var(--color-bg)] flex flex-col">
      {/* Header — hidden while the timer tab is running */}
      {!(isSessionActive && tab === 'timer') && <div className="px-4 pt-4 lg:pt-10 pb-2 flex items-end justify-between">
        <h1 className="text-2xl font-black text-[var(--color-text)]">
          <span style={{ color: 'var(--color-pillar-workout)' }}>Workout</span>
        </h1>
      </div>}

      {/* Tab bar */}
      {!(isSessionActive && tab === 'timer') && <div className="px-4 flex gap-1 bg-[var(--color-bg)] sticky top-0 z-10 pt-2 pb-3 border-b border-white/5">
        {TABS.map((t) => {
          const locked = (isSessionActive || showWarmupTimer || showWorkoutCountdown) && t.id !== 'timer'
          return (
            <button
              key={t.id}
              onClick={() => !locked && setTab(t.id)}
              disabled={locked}
              style={tab === t.id ? { backgroundColor: 'var(--color-pillar-workout)' } : undefined}
              className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                tab === t.id
                  ? 'text-white'
                  : locked
                  ? 'text-[var(--color-text-muted)] opacity-30 cursor-not-allowed'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>}

      {/* Content */}
      <div className={`page-frame flex-1 px-4 ${isSessionActive && tab === 'timer' ? 'py-2 pb-2' : 'py-4 pb-24'}`}>
        {tab === 'wods' && (
          <>
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl p-1.5" style={{ backgroundColor: 'var(--color-bg-card)' }}>
              <button
                type="button"
                onClick={() => navigate('/workout/custom')}
                className="min-w-0 rounded-xl px-2 py-2.5 text-sm font-semibold leading-tight text-center"
                style={{ backgroundColor: 'var(--color-bg-elevated)', color: 'var(--color-text)' }}
              >
                Meine Workouts{myWorkouts.length > 0 ? ` (${myWorkouts.length})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="min-w-0 rounded-xl px-2 py-2.5 text-sm font-semibold leading-tight text-center"
                style={{ backgroundColor: 'var(--color-bg-elevated)', color: 'var(--color-text)' }}
              >
                Session einfügen
              </button>
              <button
                type="button"
                onClick={() => setWizardOpen(true)}
                className="min-w-0 rounded-xl px-2 py-2.5 text-sm font-semibold leading-tight text-center"
                style={{ backgroundColor: 'var(--color-bg-elevated)', color: 'var(--color-text)' }}
              >
                Neues Workout
              </button>
            </div>

            <div className="mt-3">
              <TodaysWod />
            </div>

            <div className="py-1.5 flex items-center justify-between gap-3 text-xs" style={{ color: 'var(--color-text-muted)' }}>
              <span className="shrink-0">Standort & Equipment</span>
              <select
                value={location ?? ''}
                onChange={(e) => {
                  const next = e.target.value as WorkoutLocation | ''
                  if (!next) {
                    handleLocationSelect(location as WorkoutLocation)
                    return
                  }
                  if (equipmentSpecified) setClearEquipmentTick((tick) => tick + 1)
                  setLocation(next)
                  try { localStorage.setItem(LOCATION_STORAGE_KEY, next) } catch { /* ignore */ }
                }}
                className="min-w-0 max-w-[60%] px-2.5 py-1 rounded-md text-xs focus:outline-none"
                style={{
                  backgroundColor: 'var(--color-bg-elevated)',
                  color: 'var(--color-text)',
                  border: '1px solid rgba(255,255,255,0.12)',
                }}
              >
                <option value="">Alle</option>
                {LOCATIONS.map((loc) => (
                  <option key={loc.id} value={loc.id}>{loc.emoji} {loc.label}</option>
                ))}
              </select>
            </div>
            {equipmentSpecified && (
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Ort-Filter aus, solange Equipment gesucht wird.
              </p>
            )}
            <WodList
              onSelectWod={(name) => navigate(`/workout/${encodeURIComponent(name)}`)}
              equipmentFilter={equipmentForLocation}
              silentMode={silentMode}
              clearEquipmentTick={clearEquipmentTick}
              onEquipmentSpecifiedChange={setEquipmentSpecified}
            />
          </>
        )}
        {tab === 'timer' && (
          <div className="py-4">
            {timerConfig ? (
              <>
                {timerConfig.blocks && (timerConfig.runBlocks || isChained(timerConfig.blocks)) ? (
                  showWarmupTimer || showWorkoutCountdown ? null : (
                    <BlockSession
                      key={timerKey}
                      blocks={timerConfig.blocks}
                      workoutName={timerConfig.workoutName}
                      onSessionEnd={() => window.dispatchEvent(new CustomEvent('carveout:workout-completed'))}
                      onBackToConfig={sessionDraft ? backToConfig : undefined}
                    />
                  )
                ) : timerConfig.mode === 'krafttraining' && timerConfig.kraftConfig ? (
                  showWarmupTimer || showWorkoutCountdown ? null : (
                  <KraftTimerView
                    exercises={timerConfig.kraftConfig.exercises}
                    restBetweenSets={timerConfig.kraftConfig.restBetweenSets}
                    restBetweenExercises={timerConfig.kraftConfig.restBetweenExercises}
                    workoutName={timerConfig.workoutName}
                    onShowHistory={() => setTab('history')}
                  />
                  )
                ) : (
                  <TimerView key={timerKey}
                    adHocLog={!!timerConfig.adHocLog}
                    initialMode={timerConfig.mode as Exclude<typeof timerConfig.mode, 'krafttraining'>}
                    initialMinutes={timerConfig.minutes}
                    exercises={timerConfig.exercises}
                    workoutName={timerConfig.workoutName}
                    warmupPending={showWarmupTimer || showWorkoutCountdown}
                    initialTabataWork={timerConfig.tabataWork}
                    initialTabataRest={timerConfig.tabataRest}
                    initialTabataRounds={timerConfig.tabataRounds}
                    initialEmomInterval={timerConfig.emomInterval}
                    initialEmomRounds={timerConfig.emomRounds}
                    scheme={timerConfig.scheme}
                    onShowHistory={() => setTab('history')}
                  />
                )}
                {!(timerConfig.blocks && (timerConfig.runBlocks || isChained(timerConfig.blocks)) && sessionDraft) && (
                  <button
                    onClick={() => setTimerConfig(null)}
                    className="mt-4 w-full py-2.5 rounded-xl text-xs"
                    style={{ color: 'var(--color-text-muted)', backgroundColor: 'var(--color-bg-card)' }}
                  >
                    ← Neu konfigurieren
                  </button>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center gap-5 pt-16 pb-8">
                <div style={{ fontSize: 48 }}>⏱</div>
                <p className="text-sm text-center" style={{ color: 'var(--color-text-muted)' }}>
                  Wähle Modus, Dauer und optionale Übungen für deinen Timer.
                </p>
                <button
                  onClick={() => { setAdhocPreset(null); setAdhocKey((key) => key + 1); setAdhocOpen(true) }}
                  className="px-8 py-3.5 rounded-2xl font-bold text-base"
                  style={{ backgroundColor: '#E8642A', color: 'white' }}
                >
                  Timer konfigurieren
                </button>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="px-8 py-3 rounded-2xl font-semibold text-sm"
                  style={{ backgroundColor: 'var(--color-bg-card)', color: 'var(--color-text)' }}
                >
                  Session einfügen
                </button>
              </div>
            )}
          </div>
        )}
        {tab === 'history' && <WodHistoryList />}
      </div>

      <FreeTimerWizard
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onStart={handleWizardStart}
        onSaveOnly={handleWizardSaveOnly}
        variant="save"
      />
      <FreeTimerWizard
        key={adhocKey}
        isOpen={adhocOpen}
        onClose={() => { setAdhocOpen(false); setAdhocPreset(null) }}
        onStart={handleAdhocStart}
        variant="adhoc"
        title={adhocPreset?.name}
        initialStep={adhocPreset?.blocks && isChained(adhocPreset.blocks) ? 3 : adhocPreset ? 1 : 0}
        initialValues={adhocPreset ?? undefined}
      />
      <SessionImportSheet
        isOpen={importOpen}
        onClose={() => { setImportOpen(false); setImportDraft(null) }}
        onStart={handleImportStart}
        initialDraft={importDraft}
      />
      <WarmupTimer
        isOpen={showWarmupTimer}
        routine={warmupRoutine}
        onClose={() => setShowWarmupTimer(false)}
        onStartWorkout={() => { setShowWarmupTimer(false); setShowWorkoutCountdown(true) }}
      />
      <WorkoutCountdown
        isOpen={showWorkoutCountdown}
        onComplete={() => setShowWorkoutCountdown(false)}
      />
    </div>
  )
}
