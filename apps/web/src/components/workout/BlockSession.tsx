import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSessionStore } from '../../store/sessionStore'
import { useAuthStore } from '../../store/authStore'
import {
  blockColor,
  blockLabel,
  blockPreviewLines,
  blockSummary,
  chainEntryName,
  gateAfter,
  isWorkBlock,
  sessionHome,
  type BlockGate,
  type WorkoutBlock,
} from '../../lib/workoutBlocks'
import { useWakeLock } from '../../hooks/useWakeLock'
import { useAudio } from '../../hooks/useAudio'
import { TimerView } from './TimerView'
import { KraftTimerView } from './KraftTimerView'
import { FlowTimerView } from './FlowTimerView'
import { SessionChromeBar } from './SessionChromeBar'
import { BreathworkSession } from '../meditation/BreathworkSession'
import { AdHocMeditationTimer } from '../meditation/AdHocMeditationTimer'
import type { WizardExercise } from '../../lib/customWorkouts'

interface Props {
  blocks: WorkoutBlock[]
  workoutName?: string
  onSessionEnd?: () => void
  /** Abort the running session and reopen the previous config UI. */
  onBackToConfig?: () => void
  /** Leave-label in the chrome bar. Default: back to config. */
  backLabel?: string
}

function formatSecs(total: number) {
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function withParsedSets(exercises: WizardExercise[]): WizardExercise[] {
  return exercises.map((exercise) => {
    const hold = exercise.rep_count == null && exercise.seconds != null
    if (exercise.sets && (exercise.rep_count || hold)) return exercise
    const match = `${exercise.detail ?? ''} ${exercise.name}`.match(/(\d+)\s*[x×]\s*(\d+)/)
    if (!match) {
      if (hold) return { ...exercise, sets: exercise.sets ?? 3 }
      return { ...exercise, sets: exercise.sets ?? 3, rep_count: exercise.rep_count ?? 8 }
    }
    return {
      ...exercise,
      sets: exercise.sets ?? Number(match[1]),
      rep_count: hold ? undefined : exercise.rep_count ?? Number(match[2]),
    }
  })
}

function firstWorkIndex(blocks: WorkoutBlock[]): number {
  const index = blocks.findIndex(isWorkBlock)
  return index < 0 ? 0 : index
}

export function BlockSession({ blocks, workoutName, onSessionEnd, onBackToConfig, backLabel }: Props) {
  const navigate = useNavigate()
  const lang = useAuthStore((s) => s.profile?.language ?? 'de')
  const isDe = lang === 'de'
  const finishHome = sessionHome(blocks)
  const finishPath = finishHome === 'meditation' ? '/meditation' : finishHome === 'stretching' ? '/stretching' : '/home'
  const finishCta = finishHome === 'meditation'
    ? (isDe ? 'Zurück zu Meditation' : 'Back to Meditation')
    : finishHome === 'stretching'
      ? (isDe ? 'Zurück zu Stretching' : 'Back to Stretching')
      : (isDe ? 'Zurück zu Mein Tag' : 'Back to My Day')

  const setSessionActive = useSessionStore((s) => s.setSessionActive)
  const opening = blocks[0]?.kind === 'pause' ? gateAfter(blocks, -1) : null
  const [index, setIndex] = useState(() => (opening ? -1 : firstWorkIndex(blocks)))
  const [gate, setGate] = useState<BlockGate | null>(opening)
  const [left, setLeft] = useState(() => opening?.pauseSec ?? 0)
  const [awaitingConfirm, setAwaitingConfirm] = useState(false)
  const [finished, setFinished] = useState(false)
  const [gatePaused, setGatePaused] = useState(false)

  function requestBackToConfig() {
    if (!onBackToConfig || finished) return
    const ok = window.confirm(isDe ? 'Übung abbrechen?' : 'Abort exercise?')
    if (ok) onBackToConfig()
  }
  const gateLock = useRef(false)
  const confirmChimePlayed = useRef(false)
  useWakeLock(!finished)
  const audio = useAudio()

  useLayoutEffect(() => {
    setSessionActive(true)
    return () => setSessionActive(false)
  }, [index, gate, finished, setSessionActive])

  useEffect(() => {
    if (!gate || finished || gatePaused || awaitingConfirm) return
    if (left < 1 || left > 3) return
    void audio.playBeep()
  }, [gate, finished, gatePaused, awaitingConfirm, left, audio])

  useEffect(() => {
    if (!gate || finished || gatePaused || awaitingConfirm) return
    if (left <= 0) {
      // Trailing pause with no next block: end the session.
      if (gate.nextIndex < 0) {
        if (gateLock.current) return
        gateLock.current = true
        setGate(null)
        setFinished(true)
        onSessionEnd?.()
        return
      }
      // Work blocks always need an explicit tap before continuing.
      setAwaitingConfirm(true)
      if (!confirmChimePlayed.current) {
        confirmChimePlayed.current = true
        // Gong only after meditation/breath (played by those children). Between other
        // blocks use a longer beep so ambient music is not covered by the 5.5s sample.
        void audio.playLongBeep()
      }
      return
    }
    const id = window.setTimeout(() => setLeft((value) => value - 1), 1000)
    return () => window.clearTimeout(id)
  }, [gate, left, finished, gatePaused, awaitingConfirm, onSessionEnd, audio])

  function finish() {
    gateLock.current = true
    setGate(null)
    setAwaitingConfirm(false)
    setFinished(true)
    onSessionEnd?.()
  }

  function continueNext() {
    if (!gate || gateLock.current) return
    gateLock.current = true
    if (gate.nextIndex < 0) {
      finish()
      return
    }
    setIndex(gate.nextIndex)
    setGate(null)
    setAwaitingConfirm(false)
  }

  function skipNext() {
    if (!gate || gateLock.current) return
    if (gate.skipIndex == null) {
      finish()
      return
    }
    const following = gateAfter(blocks, gate.skipIndex)
    if (!following) {
      finish()
      return
    }
    gateLock.current = false
    confirmChimePlayed.current = false
    setGatePaused(false)
    setAwaitingConfirm(false)
    setGate(following)
    setLeft(following.pauseSec)
  }

  function handoff(fromIndex: number) {
    const next = gateAfter(blocks, fromIndex)
    gateLock.current = false
    confirmChimePlayed.current = false
    setGatePaused(false)
    setAwaitingConfirm(false)
    if (!next) {
      finish()
      return
    }
    // Always show the gate — including after warmup — so the next block starts only on confirm.
    setGate(next)
    setLeft(next.pauseSec)
  }

  if (finished) {
    return (
      <div className="flex flex-col items-center gap-5 py-8 text-center">
        <p style={{ fontSize: 64, lineHeight: 1 }}>🎉</p>
        <p className="text-2xl font-black" style={{ color: '#10B981' }}>{isDe ? 'Gut gemacht!' : 'Well done!'}</p>
        {workoutName && <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>{workoutName}</p>}
        <div className="flex flex-col gap-3 w-full mt-2">
          {finishHome === 'workout' && (
            <button
              onClick={() => navigate('/stretching')}
              className="py-3.5 rounded-2xl font-bold text-base text-white"
              style={{ backgroundColor: 'var(--color-pillar-stretching)' }}
            >
              {isDe ? 'Cooldown · Mobilität' : 'Cooldown · Mobility'}
            </button>
          )}
          <button
            onClick={() => navigate(finishPath)}
            className="py-3.5 rounded-2xl font-bold text-base text-white"
            style={{ backgroundColor: finishHome === 'meditation' ? 'var(--color-pillar-meditation)' : finishHome === 'stretching' ? 'var(--color-pillar-stretching)' : '#E8642A' }}
          >
            {finishCta}
          </button>
        </div>
      </div>
    )
  }

  if (gate) {
    const next = gate.nextIndex >= 0 ? blocks[gate.nextIndex] : undefined
    const nextLabel = next ? blockLabel(next) : ''
    const accent = next ? blockColor(next) : '#60A5FA'
    // Show the next-part list for the whole gate (pause + confirm). Continue is
    // available during the countdown, so waiting for awaitingConfirm hid the list.
    const preview = next ? blockPreviewLines(next) : []
    const summary = next && next.kind !== 'krafttraining' && next.kind !== 'flow'
      ? blockSummary(next)
      : ''
    const scheme = next && 'scheme' in next ? next.scheme : undefined
    const showOverview = Boolean(next && (preview.length > 0 || scheme || summary))
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: accent }}>
          {awaitingConfirm
            ? (isDe ? 'Bereit?' : 'Ready?')
            : (isDe ? 'Pause' : 'Rest')}
        </p>
        {!awaitingConfirm && (
          <p className="font-mono font-black" style={{ fontSize: 'clamp(72px, 22vw, 100px)', color: accent }}>
            {formatSecs(left)}
          </p>
        )}
        {awaitingConfirm && next && (
          <p className="text-2xl font-black px-2" style={{ color: accent }}>
            {isDe ? `Weiter mit ${nextLabel}?` : `Continue with ${nextLabel}?`}
          </p>
        )}
        {!awaitingConfirm && (
          <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
            {next
              ? (isDe ? `Als Nächstes: ${nextLabel}` : `Up next: ${nextLabel}`)
              : (isDe ? 'Letzte Pause' : 'Final rest')}
          </p>
        )}
        {showOverview && (
          <div
            className="w-full rounded-2xl p-4 text-left space-y-2"
            style={{ backgroundColor: 'var(--color-bg-card)' }}
          >
            {scheme && (
              <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{scheme}</p>
            )}
            {summary && (
              <p className="text-xs font-medium uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                {summary}
              </p>
            )}
            {preview.length > 0 && (
              <div className="space-y-1">
                {preview.map((line, i) => (
                  <div key={`${line.name}-${i}`}>
                    {line.groupLabel && (
                      <p className="text-[10px] font-bold uppercase tracking-wider pt-1" style={{ color: '#E8642A' }}>
                        {line.groupLabel}
                      </p>
                    )}
                    <div className="flex items-center gap-2 text-sm">
                      <span className="w-5 flex-shrink-0 text-xs" style={{ color: 'var(--color-text-muted)' }}>{i + 1}.</span>
                      <span className="flex-1" style={{ color: 'var(--color-text)' }}>{line.name}</span>
                      {line.meta && (
                        <span className="text-xs tabular-nums" style={{ color: 'var(--color-text-muted)' }}>{line.meta}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {awaitingConfirm && (
          <p className="text-sm px-4" style={{ color: 'var(--color-text-muted)' }}>
            {isDe
              ? 'Tippe auf Weiter, um den nächsten Teil zu starten.'
              : 'Tap Continue to start the next part.'}
          </p>
        )}
        <div className="flex flex-col gap-3 w-full mt-2">
          {!awaitingConfirm && (
            <button
              type="button"
              onClick={() => setGatePaused((value) => !value)}
              className="py-3 rounded-2xl font-semibold text-sm"
              style={{ backgroundColor: 'var(--color-bg-card)', color: 'var(--color-text)' }}
            >
              {gatePaused
                ? (isDe ? 'Fortsetzen' : 'Resume')
                : (isDe ? 'Pause' : 'Pause')}
            </button>
          )}
          {next && (
            <button
              type="button"
              onClick={continueNext}
              className="py-3.5 rounded-2xl font-bold text-base text-white"
              style={{ backgroundColor: accent }}
            >
              {isDe ? `Weiter mit ${nextLabel}` : `Continue with ${nextLabel}`}
            </button>
          )}
          {next && (
            <button
              type="button"
              onClick={skipNext}
              className="py-3 rounded-2xl font-semibold text-sm"
              style={{ backgroundColor: 'var(--color-bg-card)', color: 'var(--color-text-muted)' }}
            >
              {isDe ? 'Überspringen' : 'Skip'}
            </button>
          )}
          {onBackToConfig && (
            <SessionChromeBar onBackToConfig={requestBackToConfig} isDe={isDe} backLabel={backLabel} />
          )}
        </div>
      </div>
    )
  }

  const block = blocks[index]
  if (!block || block.kind === 'pause') return null
  const entryName = chainEntryName(workoutName, block)

  if (block.kind === 'krafttraining') {
    return (
      <KraftTimerView
        key={block.id}
        autoStart
        exercises={withParsedSets(block.exercises)}
        restBetweenSets={block.restBetweenSets}
        restBetweenExercises={block.restBetweenExercises}
        workoutName={entryName}
        onChainedFinish={() => handoff(index)}
        onBackToConfig={onBackToConfig ? requestBackToConfig : undefined}
      />
    )
  }

  if (block.kind === 'flow') {
    return (
      <FlowTimerView
        key={block.id}
        exercises={block.exercises}
        restSec={block.restSec}
        role={block.role}
        workoutName={entryName}
        onChainedFinish={() => handoff(index)}
        onBackToConfig={onBackToConfig ? requestBackToConfig : undefined}
      />
    )
  }

  const mindfulLang = lang === 'en' || lang === 'es' ? lang : 'de'
  if (block.kind === 'breath') {
    return (
      <div>
        <BreathworkSession
          key={block.id}
          chained
          lang={mindfulLang}
          technique={{
            id: block.id,
            name: block.name,
            description: block.note ?? '',
            inhale_sec: block.inhaleSec,
            hold_in_sec: block.holdInSec,
            exhale_sec: block.exhaleSec,
            hold_out_sec: block.holdOutSec,
            cycles: block.cycles,
            difficulty: 'custom',
          }}
          onFinish={() => handoff(index)}
        />
        <SessionChromeBar onBackToConfig={onBackToConfig ? requestBackToConfig : undefined} isDe={isDe} backLabel={backLabel} />
      </div>
    )
  }

  if (block.kind === 'meditation') {
    return (
      <div>
        <AdHocMeditationTimer
          key={block.id}
          chained
          lang={mindfulLang}
          duration={block.minutes}
          sound={block.sound}
          title={block.name}
          note={block.note}
          onFinish={() => handoff(index)}
        />
        <SessionChromeBar onBackToConfig={onBackToConfig ? requestBackToConfig : undefined} isDe={isDe} backLabel={backLabel} />
      </div>
    )
  }

  const mode = block.kind
  return (
    <TimerView
      key={block.id}
      adHocLog
      initialMode={mode}
      initialMinutes={mode === 'emom' ? block.intervalMin * block.rounds : mode === 'tabata' ? Math.max(1, Math.round((block.workSec + block.restSec) * block.rounds / 60)) : block.minutes}
      exercises={block.exercises}
      scheme={block.scheme}
      workoutName={entryName}
      initialEmomInterval={mode === 'emom' ? block.intervalMin : undefined}
      initialEmomRounds={mode === 'emom' ? block.rounds : undefined}
      initialTabataWork={mode === 'tabata' ? block.workSec : undefined}
      initialTabataRest={mode === 'tabata' ? block.restSec : undefined}
      initialTabataRounds={mode === 'tabata' ? block.rounds : undefined}
      onChainedFinish={() => handoff(index)}
      onBackToConfig={onBackToConfig ? requestBackToConfig : undefined}
    />
  )
}
