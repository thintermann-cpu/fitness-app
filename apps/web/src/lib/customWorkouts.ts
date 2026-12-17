import type { SessionHome, WorkoutBlock } from './workoutBlocks'

export interface WizardExercise {
  id: string
  name: string
  detail?: string
  sets?: number
  rep_count?: number
  /** Isometric hold in seconds. A strength exercise may use this instead of reps. */
  seconds?: number
  weight_level?: 'leicht' | 'mittel' | 'schwer'
  /** Exact load in kilograms, from a session import. */
  weightKg?: number
  /** Load that is not a single number, e.g. "2×24 kg". */
  weightText?: string
  /** Optional cue: execution, tempo, or form. */
  note?: string
  /** Shared by two or more consecutive exercises. One set of each, then rest. */
  supersetId?: string
}

export interface CustomWorkout {
  id: string
  name: string
  mode: 'fortime' | 'amrap' | 'emom' | 'tabata' | 'krafttraining'
  minutes: number
  exercises: WizardExercise[]
  createdAt: string
  restBetweenSets?: number
  restBetweenExercises?: number
  tabataWork?: number
  tabataRest?: number
  tabataRounds?: number
  emomInterval?: number
  emomRounds?: number
  equipment?: string[]
  /** Shared prescription, e.g. "3 Runden · 21-15-9". */
  scheme?: string
  /** Ordered parts. A chain is two or more work parts, with optional pauses between them. */
  blocks?: WorkoutBlock[]
  /** Start the saved part list directly. The wizard would rewrite the first part. */
  directStart?: boolean
  /** Pillar list that shows this save. Missing on older rows; then the parts decide. */
  home?: SessionHome
}

export interface CustomSession {
  id: string
  name: string
  exerciseIds: string[]
  exerciseNames: string[]
  createdAt: string
}

/** Workouts created before this instant with exactly one exercise are removed once. Newer ones stay. */
export const SINGLE_EXERCISE_CLEANUP_BEFORE = '2026-09-29T05:00:00.000Z'

export function isStaleSingleExerciseWorkout(
  workout: { exercises?: unknown[] | null; createdAt: string },
  cutoff = SINGLE_EXERCISE_CLEANUP_BEFORE,
): boolean {
  if ((workout.exercises?.length ?? 0) !== 1) return false
  const created = Date.parse(workout.createdAt)
  const limit = Date.parse(cutoff)
  if (Number.isNaN(created) || Number.isNaN(limit)) return false
  return created < limit
}

const WK_KEY = 'carveout_custom_workouts'
const SS_KEY = 'carveout_custom_sessions'

function load<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]') as T[]
  } catch {
    return []
  }
}

function persist<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items))
  } catch {}
}

// localStorage fallbacks used by useCustomWorkouts hook
export function loadLocalWorkouts(): CustomWorkout[] {
  return load<CustomWorkout>(WK_KEY)
}

export function saveLocalWorkout(w: CustomWorkout): void {
  persist(WK_KEY, [w, ...loadLocalWorkouts().filter((x) => x.id !== w.id)])
}

export function deleteLocalWorkout(id: string): void {
  persist(WK_KEY, loadLocalWorkouts().filter((w) => w.id !== id))
}

// CustomSession remains localStorage-only
export function loadCustomSessions(): CustomSession[] {
  return load<CustomSession>(SS_KEY)
}

export function saveCustomSession(s: CustomSession): void {
  persist(SS_KEY, [s, ...loadCustomSessions().filter((x) => x.id !== s.id)])
}

export function deleteCustomSession(id: string): void {
  persist(SS_KEY, loadCustomSessions().filter((s) => s.id !== id))
}
