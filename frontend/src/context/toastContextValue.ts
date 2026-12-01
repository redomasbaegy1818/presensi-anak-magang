import { createContext } from 'react';
import type { ToastTone } from '../components/ui/index.ts';

export interface ShowToastOptions {
  tone?: ToastTone;
  title: string;
  message: string;
  durationMs?: number;
}

export interface ToastContextValue {
  showToast: (options: ShowToastOptions) => void;
  hideToast: () => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

