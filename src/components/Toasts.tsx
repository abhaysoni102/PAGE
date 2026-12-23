import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Transient confirmations. Used only for things that happen out of view —
 * a file written, a digest sent — never to confirm an edit the user can
 * already see take effect on screen.
 */

interface Toast {
  id: number;
  message: string;
  tone: 'neutral' | 'behind';
}

interface ToastApi {
  push: (message: string, tone?: 'neutral' | 'behind') => void;
}

const ToastContext = createContext<ToastApi>({ push: () => {} });

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((message: string, tone: 'neutral' | 'behind' = 'neutral') => {
    const id = nextId++;
    setToasts((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, tone === 'behind' ? 6500 : 3800);
  }, []);

  const api = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div className="toast" key={toast.id} data-tone={toast.tone === 'behind' ? 'behind' : undefined}>
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = (): ToastApi => useContext(ToastContext);
