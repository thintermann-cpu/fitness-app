import { BlockSession } from '../workout/BlockSession'
import type { CustomWorkout } from '../../lib/customWorkouts'
import { blockLabel, isWorkBlock, type WorkoutBlock } from '../../lib/workoutBlocks'

export function SavedChainList({
  sessions,
  accent,
  onStart,
  onDelete,
}: {
  sessions: CustomWorkout[]
  accent: string
  onStart: (session: CustomWorkout) => void
  onDelete: (id: string) => void
}) {
  if (sessions.length === 0) return null
  return (
    <div className="space-y-2">
      {sessions.map((session) => {
        const chain = session.blocks?.filter(isWorkBlock).map((block) => blockLabel(block)).join(' → ')
        return (
          <div
            key={session.id}
            className="flex w-full min-w-0 items-center gap-2.5 rounded-xl px-3 py-2.5"
            style={{ backgroundColor: 'var(--color-bg-card)' }}
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate" style={{ color: 'var(--color-text)' }}>
                {session.name}
              </p>
              {chain && (
                <p className="text-xs truncate" style={{ color: 'var(--color-text-muted)' }}>
                  {chain}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onStart(session)}
              className="text-xs font-bold px-3 py-2 rounded-lg shrink-0"
              style={{ backgroundColor: `${accent}20`, color: accent, minHeight: 44, minWidth: 44 }}
              aria-label="Starten"
            >
              ▶
            </button>
            <button
              type="button"
              onClick={() => onDelete(session.id)}
              className="text-xs shrink-0 flex items-center justify-center rounded-lg"
              style={{ color: '#ef4444', minHeight: 44, minWidth: 44 }}
              aria-label="Löschen"
            >
              ✕
            </button>
          </div>
        )
      })}
    </div>
  )
}

export function SavedChainPlayer({
  name,
  blocks,
  onLeave,
}: {
  name: string
  blocks: WorkoutBlock[]
  onLeave: () => void
}) {
  return (
    <div className="page-frame min-h-full bg-[var(--color-bg)] flex flex-col overflow-x-hidden">
      <div className="flex-1 px-4 py-4 page-frame overflow-y-auto">
        <BlockSession
          blocks={blocks}
          workoutName={name}
          onBackToConfig={onLeave}
          backLabel="← Zurück"
        />
      </div>
    </div>
  )
}
