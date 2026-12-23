import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Modal } from './Modal';

/**
 * A confirmation dialog built into the page.
 *
 * Replaces window.confirm, which is styled by the browser, cannot be made to
 * match anything, and is silently refused inside sandboxed frames — a native
 * confirm there returns false, so a delete button would appear to do nothing.
 * Building it in keeps destructive actions working identically wherever the
 * app is served.
 */

interface ConfirmRequest {
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
}

type Confirm = (request: ConfirmRequest) => Promise<boolean>;

const ConfirmContext = createContext<Confirm>(async () => false);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<Confirm>((next) => {
    setRequest(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setRequest(null);
  }, []);

  const api = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={api}>
      {children}
      {request && (
        <Modal
          title={request.title}
          onClose={() => settle(false)}
          footer={
            <>
              <button className="btn" onClick={() => settle(false)}>Cancel</button>
              <button
                className="btn"
                data-variant={request.destructive ? 'danger' : 'primary'}
                onClick={() => settle(true)}
              >
                {request.confirmLabel ?? 'Confirm'}
              </button>
            </>
          }
        >
          <p className="small" style={{ color: 'var(--ink-2)' }}>{request.body}</p>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}

export const useConfirm = (): Confirm => useContext(ConfirmContext);
