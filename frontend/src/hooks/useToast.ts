import { useContext } from 'react';
import {
  ToastContext,
  type ToastContextValue,
} from '../context/toastContextValue.ts';

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast harus dipanggil di dalam ToastProvider.');
  }
  return ctx;
}

