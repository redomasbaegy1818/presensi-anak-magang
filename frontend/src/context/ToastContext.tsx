import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Toast, type ToastTone } from '../components/ui/index.ts';
import {
  ToastContext,
  type ShowToastOptions,
  type ToastContextValue,
} from './toastContextValue.ts';

interface ToastState {
  id: number;
  open: boolean;
  tone: ToastTone;
  title: string;
  message: string;
  durationMs?: number;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState>({
    id: 0,
    open: false,
    tone: 'success',
    title: '',
    message: '',
  });

  const showToast = useCallback((options: ShowToastOptions) => {
    setToast((prev) => ({
      id: prev.id + 1,
      open: true,
      tone: options.tone ?? 'success',
      title: options.title,
      message: options.message,
      durationMs: options.durationMs,
    }));
  }, []);

  const hideToast = useCallback(() => {
    setToast((prev) => ({ ...prev, open: false }));
  }, []);

  const contextValue = useMemo<ToastContextValue>(
    () => ({ showToast, hideToast }),
    [showToast, hideToast],
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <Toast
        key={toast.id}
        open={toast.open}
        tone={toast.tone}
        title={toast.title}
        message={toast.message}
        durationMs={toast.durationMs}
        onClose={hideToast}
      />
    </ToastContext.Provider>
  );
}

