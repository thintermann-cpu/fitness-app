import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { useAuthStore } from '../store/authStore'
import {
  type CustomWorkout,
  loadLocalWorkouts,
  saveLocalWorkout,
  deleteLocalWorkout,
  isStaleSingleExerciseWorkout,
} from '../lib/customWorkouts'
import { readBlocks, type SessionHome } from '../lib/workoutBlocks'

interface DbRow {
  id: string
  user_id: string
  name: string
  mode: string
  config: Record<string, unknown>
  exercises: CustomWorkout['exercises']
  with_warmup: boolean
  created_at: string
  updated_at: string
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' ? v : undefined
}

function dbToWorkout(row: DbRow): CustomWorkout {
  const cfg = row.config ?? {}
  const equipment = Array.isArray(cfg.equipment)
    ? cfg.equipment.filter((x): x is string => typeof x === 'string')
    : undefined
  return {
    id:                   row.id,
    name:                 row.name,
    mode:                 row.mode as CustomWorkout['mode'],
    minutes:              num(cfg.minutes) ?? 0,
    exercises:            row.exercises ?? [],
    createdAt:            row.created_at,
    restBetweenSets:      num(cfg.restBetweenSets),
    restBetweenExercises: num(cfg.restBetweenExercises),
    tabataWork:           num(cfg.tabataWork),
    tabataRest:           num(cfg.tabataRest),
    tabataRounds:         num(cfg.tabataRounds),
    emomInterval:         num(cfg.emomInterval),
    emomRounds:           num(cfg.emomRounds),
    equipment,
    scheme: typeof cfg.scheme === 'string' ? cfg.scheme : undefined,
    blocks: readBlocks(cfg.blocks),
    directStart: cfg.directStart === true,
    home: readHome(cfg.home),
  }
}

function readHome(value: unknown): SessionHome | undefined {
  if (value === 'workout' || value === 'stretching' || value === 'meditation') return value
  return undefined
}

function workoutToDb(w: CustomWorkout, userId: string) {
  return {
    id:       w.id,
    user_id:  userId,
    name:     w.name,
    mode:     w.mode,
    config: {
      minutes:              w.minutes,
      restBetweenSets:      w.restBetweenSets,
      restBetweenExercises: w.restBetweenExercises,
      tabataWork:           w.tabataWork,
      tabataRest:           w.tabataRest,
      tabataRounds:         w.tabataRounds,
      emomInterval:         w.emomInterval,
      emomRounds:           w.emomRounds,
      equipment:            w.equipment,
      scheme:               w.scheme,
      blocks:               w.blocks,
      directStart:          w.directStart === true,
      home:                 w.home,
    },
    exercises:   w.exercises,
    with_warmup: false,
  }
}

async function withoutStaleSingleExercise(workouts: CustomWorkout[], localOnly: boolean): Promise<CustomWorkout[]> {
  const stale = workouts.filter((w) => isStaleSingleExerciseWorkout(w))
  if (stale.length === 0) return workouts
  const ids = stale.map((w) => w.id)
  for (const id of ids) deleteLocalWorkout(id)
  if (!localOnly) {
    const { error } = await supabase.from('custom_workouts').delete().in('id', ids)
    if (error) {
      console.error('[useCustomWorkouts] single-exercise cleanup:', error.message)
      return workouts
    }
  }
  const drop = new Set(ids)
  return workouts.filter((w) => !drop.has(w.id))
}

export function useCustomWorkouts() {
  const queryClient = useQueryClient()
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const qk = ['custom_workouts', userId ?? 'local'] as const

  const query = useQuery({
    queryKey: qk,
    // Wait for auth to resolve before querying (avoids caching empty result for unauthenticated state)
    enabled: isSupabaseConfigured ? !!userId : true,
    queryFn: async (): Promise<CustomWorkout[]> => {
      if (!isSupabaseConfigured || !userId) return withoutStaleSingleExercise(loadLocalWorkouts(), true)
      const { data, error } = await supabase
        .from('custom_workouts')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) {
        console.error('[useCustomWorkouts] SELECT error:', error.message)
        return withoutStaleSingleExercise(loadLocalWorkouts(), true)
      }
      return withoutStaleSingleExercise((data as DbRow[]).map(dbToWorkout), false)
    },
  })

  const addWorkout = useMutation({
    mutationFn: async (w: CustomWorkout): Promise<CustomWorkout> => {
      if (!isSupabaseConfigured || !userId) {
        saveLocalWorkout(w)
        return w
      }
      const { data, error } = await supabase
        .from('custom_workouts')
        .insert(workoutToDb(w, userId))
        .select()
        .single()
      if (error) {
        console.error('[useCustomWorkouts] INSERT error:', error.message)
        saveLocalWorkout(w)
        return w
      }
      return dbToWorkout(data as DbRow)
    },
    onSuccess: (data) => {
      queryClient.setQueryData<CustomWorkout[]>(qk, (old) =>
        old ? [data, ...old.filter((x) => x.id !== data.id)] : [data],
      )
    },
  })

  const updateWorkout = useMutation({
    mutationFn: async (w: CustomWorkout): Promise<CustomWorkout> => {
      if (!isSupabaseConfigured || !userId) {
        saveLocalWorkout(w)
        return w
      }
      const { data, error } = await supabase
        .from('custom_workouts')
        .update({ ...workoutToDb(w, userId), updated_at: new Date().toISOString() })
        .eq('id', w.id)
        .select()
        .single()
      if (error) {
        console.error('[useCustomWorkouts] UPDATE error:', error.message)
        saveLocalWorkout(w)
        return w
      }
      return dbToWorkout(data as DbRow)
    },
    onSuccess: (data) => {
      queryClient.setQueryData<CustomWorkout[]>(qk, (old) =>
        old ? old.map((x) => (x.id === data.id ? data : x)) : [data],
      )
    },
  })

  const deleteWorkout = useMutation({
    mutationFn: async (id: string): Promise<string> => {
      if (!isSupabaseConfigured || !userId) {
        deleteLocalWorkout(id)
        return id
      }
      const { error } = await supabase
        .from('custom_workouts')
        .delete()
        .eq('id', id)
      if (error) {
        console.error('[useCustomWorkouts] DELETE error:', error.message)
        deleteLocalWorkout(id)
      }
      return id
    },
    onSuccess: (id) => {
      queryClient.setQueryData<CustomWorkout[]>(qk, (old) =>
        old ? old.filter((x) => x.id !== id) : [],
      )
    },
  })

  return { ...query, addWorkout, updateWorkout, deleteWorkout }
}
