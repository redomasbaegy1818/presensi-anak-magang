import { useEffect, useRef } from 'react';
import { IconAlertCircle, IconCheckCircle, IconClock } from './Icons.tsx';

export type ToastTone = 'success' | 'warning' | 'danger';

export interface ToastProps {
  open: boolean;
  tone: ToastTone;
  title: string;
  message: string;
  durationMs?: number;
  onClose: () => void;
}

const TOAST_STYLES: Record<
  ToastTone,
  {
    container: string;
    accentBar: string;
    progressTrack: string;
    iconBox: string;
    titleText: string;
    bodyText: string;
  }
> = {
  success: {
    container: 'bg-emerald-50 border-emerald-300 shadow-[var(--shadow-md)]',
    accentBar: 'bg-emerald-500',
    progressTrack: 'bg-emerald-200/70',
    iconBox: 'bg-emerald-100 text-emerald-700',
    titleText: 'text-emerald-950',
    bodyText: 'text-emerald-800',
  },
  warning: {
    container: 'bg-orange-50 border-orange-300 shadow-[var(--shadow-md)]',
    accentBar: 'bg-orange-500',
    progressTrack: 'bg-orange-200/70',
    iconBox: 'bg-orange-100 text-orange-700',
    titleText: 'text-orange-950',
    bodyText: 'text-orange-800',
  },
  danger: {
    container: 'bg-rose-50 border-rose-300 shadow-[var(--shadow-md)]',
    accentBar: 'bg-rose-500',
    progressTrack: 'bg-rose-200/70',
    iconBox: 'bg-rose-100 text-rose-700',
    titleText: 'text-rose-950',
    bodyText: 'text-rose-800',
  },
};

export function Toast({
  open,
  tone,
  title,
  message,
  durationMs = 5500,
  onClose,
}: ToastProps) {
  const progressBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || durationMs <= 0) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [open, durationMs, onClose]);

  useEffect(() => {
    if (!open || durationMs <= 0) return;

    let rafId = 0;
    const startedAt = performance.now();

    const updateBar = (now: number) => {
      const remaining = Math.max(0, 1 - (now - startedAt) / durationMs);
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${remaining})`;
      }
      if (remaining > 0) {
        rafId = window.requestAnimationFrame(updateBar);
      }
    };

    if (progressBarRef.current) {
      progressBarRef.current.style.transform = 'scaleX(1)';
    }
    rafId = window.requestAnimationFrame(updateBar);

    return () => window.cancelAnimationFrame(rafId);
  }, [open, durationMs, tone, title, message]);

  if (!open) return null;

  const style = TOAST_STYLES[tone];
  const Icon =
    tone === 'success'
      ? IconCheckCircle
      : tone === 'warning'
        ? IconClock
        : IconAlertCircle;

  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live="polite"
      className="fixed top-4 right-4 left-4 sm:left-auto z-50 sm:w-full sm:max-w-sm pointer-events-none"
    >
      <div
        className={[
          'pointer-events-auto relative overflow-hidden rounded-[var(--radius-md)] border p-3.5 pb-4 pl-4 animate-toast-slide-in flex items-start gap-3',
          style.container,
        ].join(' ')}
      >
        <span
          aria-hidden="true"
          className={[
            'absolute inset-y-0 left-0 w-1',
            style.accentBar,
          ].join(' ')}
        />

        <span
          className={[
            'mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full',
            style.iconBox,
          ].join(' ')}
        >
          <Icon className="size-4" />
        </span>

        <div className="min-w-0 flex-1 space-y-0.5">
          <p className={['text-sm font-semibold leading-snug', style.titleText].join(' ')}>
            {title}
          </p>
          <p className={['text-xs leading-relaxed', style.bodyText].join(' ')}>
            {message}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi"
          className="shrink-0 rounded-[var(--radius-sm)] p-1 text-slate-500 hover:text-slate-800 hover:bg-black/5 transition-colors cursor-pointer"
        >
          <svg
            viewBox="0 0 16 16"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          >
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>

        {durationMs > 0 && (
          <div
            aria-hidden="true"
            className={[
              'absolute inset-x-0 bottom-0 h-1',
              style.progressTrack,
            ].join(' ')}
          >
            <div
              ref={progressBarRef}
              className={['h-full w-full origin-left', style.accentBar].join(' ')}
            />
          </div>
        )}
      </div>
    </div>
  );
}
