import { useToastStore } from '../../store/toastStore'
import { useSessionStore } from '../../store/sessionStore'
import { Toast } from './Toast'

export function ToastContainer() {
  const toasts      = useToastStore((s) => s.toasts)
  const removeToast = useToastStore((s) => s.removeToast)
  const sessionActive = useSessionStore((s) => s.isSessionActive)

  if (toasts.length === 0) return null

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      style={{
        position: 'fixed',
        top: sessionActive ? 12 : 52,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        width: '100%',
        maxWidth: 360,
        padding: '0 16px',
        pointerEvents: 'none',
      }}
    >
      {toasts.map((toast) => (
        <div key={toast.id} style={{ pointerEvents: 'auto' }}>
          <Toast toast={toast} onDismiss={() => removeToast(toast.id)} />
        </div>
      ))}
    </div>
  )
}
