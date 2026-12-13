import { create } from 'zustand'
import type { User, Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { applyProfilePoseFigure } from '../lib/poseFigure'

export type WorkoutLocation = 'home' | 'gym' | 'bodyweight' | 'outdoor'

export const DEFAULT_EQUIPMENT_BY_LOCATION: Record<WorkoutLocation, string[]> = {
  home:       ['Dumbbells', 'Kettlebell', 'Pull-up Bar', 'Resistance Bands'],
  gym:        ['Barbell', 'Dumbbells', 'Pull-up Bar', 'Rings', 'Rower', 'Bike', 'Kettlebell'],
  bodyweight: ['Bodyweight'],
  outdoor:    ['Bodyweight', 'Pull-up Bar', 'Laufen'],
}

export interface DbProfile {
  id: string
  display_name: string | null
  language: string
  primary_pillar: string | null
  active_pillars: string[]
  equipment: string[]
  equipment_by_location: Record<WorkoutLocation, string[]> | null
  goal: string | null
  role: 'admin' | 'moderator' | 'user' | null
  subscription_status: string | null
  substitution_enabled: boolean
  /** Illustration in mobility sessions. Absent until migration 033 is applied. */
  pose_figure?: 'male' | 'female' | null
  created_at: string
  updated_at: string
}

interface AuthState {
  user: User | null
  session: Session | null
  profile: DbProfile | null
  /** False while the signed-in user's profile row is still loading. */
  profileLoaded: boolean
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  initialize: () => Promise<void>
  fetchProfile: () => Promise<void>
  updateProfile: (data: Partial<Omit<DbProfile, 'id' | 'created_at'>>) => Promise<void>
}

// supabase-js serializes auth calls across tabs via an exclusive navigator.locks lock
// (lock:sb-<project-ref>-auth-token). If another tab's call never settles, that lock
// is held forever and every other tab's getSession() queues behind it indefinitely —
// this timeout keeps the app from being stuck on the loading gate in that case.
const AUTH_INIT_TIMEOUT_MS = 8000

function readStoredUser(): User | null {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
    if (!url) return null
    const ref = new URL(url).hostname.split('.')[0]
    const raw = localStorage.getItem(`sb-${ref}-auth-token`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { user?: User; currentSession?: { user?: User } }
    return parsed.user ?? parsed.currentSession?.user ?? null
  } catch {
    return null
  }
}

const storedUser = readStoredUser()

async function loadProfile(userId: string): Promise<DbProfile | null> {
  const { data } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', userId)
    .single()
  if (data?.pose_figure) applyProfilePoseFigure(data.pose_figure)
  return data ?? null
}

function clearAuthState() {
  return {
    user: null as User | null,
    session: null as Session | null,
    profile: null as DbProfile | null,
    loading: false,
    profileLoaded: true,
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  // Optimistic paint from localStorage, but keep loading until getSession confirms.
  // Otherwise a dead sb-*-auth-token leaves you "inside" the app with no usable session.
  user: storedUser,
  session: null,
  profile: null,
  profileLoaded: !storedUser,
  loading: !!storedUser,

  signIn: async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    set({
      user: data.user,
      session: data.session,
      loading: false,
      profileLoaded: !data.user,
    })
    if (!data.user) return
    loadProfile(data.user.id)
      .then((profile) => set({ profile, profileLoaded: true }))
      .catch(() => set({ profileLoaded: true }))
  },

  signUp: async (email, password) => {
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) throw error
    set({ user: data.user, session: data.session, profile: null, profileLoaded: true, loading: false })
  },

  signOut: async () => {
    await supabase.auth.signOut()
    set(clearAuthState())
  },

  fetchProfile: async () => {
    const { user } = get()
    if (!user) return
    const profile = await loadProfile(user.id)
    set({ profile, profileLoaded: true })
  },

  updateProfile: async (data) => {
    const { user } = get()
    if (!user) return
    const { error } = await supabase
      .from('user_profiles')
      .upsert({ id: user.id, ...data, updated_at: new Date().toISOString() })
    if (error) throw error
    const profile = await loadProfile(user.id)
    set({ profile })
  },

  initialize: async () => {
    try {
      const timeout = new Promise<'timeout'>((resolve) =>
        setTimeout(() => resolve('timeout'), AUTH_INIT_TIMEOUT_MS),
      )
      const sessionPromise = supabase.auth.getSession()
      const result = await Promise.race([sessionPromise, timeout])

      const applySession = (session: Session | null) => {
        const user = session?.user ?? null
        if (!user) {
          set(clearAuthState())
          return
        }
        set({ session, user, loading: false, profileLoaded: false })
        loadProfile(user.id)
          .then((profile) => set({ profile, profileLoaded: true }))
          .catch(() => set({ profileLoaded: true }))
      }

      if (result === 'timeout') {
        console.error('[authStore] getSession() timed out after', AUTH_INIT_TIMEOUT_MS, 'ms — clearing unconfirmed login')
        // No confirmed session → do not keep a zombie localStorage user in the shell.
        if (!get().session) set(clearAuthState())
        void sessionPromise.then(({ data }) => applySession(data.session)).catch(() => set(clearAuthState()))
      } else {
        applySession(result.data.session)
      }

      supabase.auth.onAuthStateChange((event, newSession) => {
        // Ignore null-session noise during token refresh only while we still have a live session.
        if (!newSession && event !== 'SIGNED_OUT' && event !== 'INITIAL_SESSION') {
          if (get().session) return
        }
        const userId = newSession?.user?.id
        if (!userId) {
          set(clearAuthState())
          return
        }
        set({
          session: newSession,
          user: newSession?.user ?? null,
          loading: false,
          profile: get().profile?.id === userId ? get().profile : null,
          profileLoaded: get().profile?.id === userId,
        })
        // Leave the auth lock before querying. Awaiting here deadlocks getSession on the next refresh.
        setTimeout(() => {
          loadProfile(userId)
            .then((profile) => set({ profile, profileLoaded: true }))
            .catch(() => set({ profileLoaded: true }))
        }, 0)
      })
    } catch {
      set(clearAuthState())
    }
  },
}))
