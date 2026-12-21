interface Props {
  onBackToConfig?: () => void
  onSkipExercise?: () => void
  isDe?: boolean
  /** Override the leave label. Default: back to config. */
  backLabel?: string
}

/** Subtle leave + skip row during an active exercise. Config left, skip right. */
export function SessionChromeBar({ onBackToConfig, onSkipExercise, isDe = true, backLabel }: Props) {
  if (!onBackToConfig && !onSkipExercise) return null
  const leave = backLabel ?? (isDe ? '← Zurück' : '← Back')
  return (
    <div className="mt-4 flex w-full items-center justify-between gap-3">
      {onBackToConfig ? (
        <button
          type="button"
          onClick={onBackToConfig}
          className="min-w-0 max-w-[48%] truncate text-left text-xs font-semibold py-2 pr-2"
          style={{ color: 'var(--color-text-muted)', background: 'none', border: 'none', minHeight: 44 }}
        >
          {leave}
        </button>
      ) : (
        <span className="min-w-0" />
      )}
      {onSkipExercise ? (
        <button
          type="button"
          onClick={onSkipExercise}
          className="shrink-0 rounded-xl px-3 py-2 text-xs font-semibold"
          style={{ backgroundColor: 'var(--color-bg-card)', color: 'var(--color-text-muted)', border: 'none', minHeight: 44 }}
        >
          {isDe ? 'Übung überspringen' : 'Skip exercise'}
        </button>
      ) : (
        <span className="min-w-0" />
      )}
    </div>
  )
}
