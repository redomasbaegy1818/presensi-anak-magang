import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getAdminParticipants } from '../../services/adminService.ts';
import { getAdminOverview } from '../../services/authService.ts';
import { getSystemHealth } from '../../services/healthService.ts';
import { ApiError } from '../../services/apiClient.ts';
import {
  IconAlertCircle,
  IconBell,
  IconCheckCircle,
  IconClock,
} from '../ui/Icons.tsx';

type NotificationSeverity = 'danger' | 'warning' | 'info';

interface AdminNotificationItem {
  id: string;
  signature: string;
  severity: NotificationSeverity;
  title: string;
  description: string;
  href: string;
  actionLabel: string;
}

const SEEN_STORAGE_KEY = 'mp_admin_seen_notifications';

function readSeenSignatures(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    }
  } catch {
    // Abaikan kegagalan baca localStorage pada mode privat.
  }
  return new Set();
}

function writeSeenSignatures(keys: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const recent = Array.from(keys).slice(-50);
    window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(recent));
  } catch {
    // Abaikan kegagalan tulis localStorage pada mode privat.
  }
}

const SEVERITY_STYLES: Record<
  NotificationSeverity,
  { badge: string; icon: typeof IconAlertCircle }
> = {
  danger: {
    badge: 'bg-rose-50 text-rose-700 border border-rose-200',
    icon: IconAlertCircle,
  },
  warning: {
    badge: 'bg-amber-50 text-amber-700 border border-amber-200',
    icon: IconClock,
  },
  info: {
    badge: 'bg-blue-50 text-blue-700 border border-blue-200',
    icon: IconBell,
  },
};

export function AdminNotificationBell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const containerRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<AdminNotificationItem[]>([]);
  const [seenKeys, setSeenKeys] = useState<Set<string>>(() =>
    readSeenSignatures(),
  );

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const [overview, health, unregistered] = await Promise.all([
        getAdminOverview(),
        getSystemHealth().catch(() => null),
        getAdminParticipants({
          status: 'ACTIVE',
          faceStatus: 'UNREGISTERED',
          limit: 1,
        }).catch(() => null),
      ]);

      const nextItems: AdminNotificationItem[] = [];
      const { summary, recentPermissions, recentAttendance, attendanceDate } =
        overview;

      if (summary.pendingPermissions > 0) {
        const names = recentPermissions
          .slice(0, 2)
          .map((item) => item.participantName)
          .join(', ');
        const ids = recentPermissions.map((item) => item.id).join(',');
        nextItems.push({
          id: 'pending-permissions',
          signature: `pending-permissions:${summary.pendingPermissions}:${ids}`,
          severity: 'info',
          title: `${summary.pendingPermissions} Pengajuan Izin Menunggu Peninjauan`,
          description: names
            ? `Permohonan terbaru dari ${names}.`
            : 'Periksa daftar izin/sakit yang perlu persetujuan admin.',
          href: '/admin/izin',
          actionLabel: 'Tinjau Izin',
        });
      }

      const outsideCount = summary.outsideLocationToday ?? 0;
      if (outsideCount > 0) {
        const outsideNames = recentAttendance
          .filter((item) => item.isOutsideLocation)
          .slice(0, 2)
          .map((item) => item.participantName)
          .join(', ');
        nextItems.push({
          id: 'outside-location',
          signature: `outside-location:${attendanceDate}:${outsideCount}:${outsideNames}`,
          severity: 'danger',
          title: `${outsideCount} Presensi di Luar Lokasi Kantor`,
          description: outsideNames
            ? `Tercatat di luar jangkauan pada ${outsideNames}.`
            : 'Terdapat peserta yang presensi di luar radius kantor hari ini.',
          href: '/admin/presensi',
          actionLabel: 'Cek Presensi',
        });
      }

      if (health && health.faceService !== 'connected') {
        nextItems.push({
          id: 'face-service-down',
          signature: `face-service-down:${attendanceDate}`,
          severity: 'danger',
          title: 'Layanan Face Service Belum Terhubung',
          description:
            'Verifikasi wajah peserta tidak dapat berjalan sampai layanan wajah aktif.',
          href: '/admin/dashboard',
          actionLabel: 'Lihat Status',
        });
      }

      if (summary.lateToday > 0) {
        nextItems.push({
          id: 'late-today',
          signature: `late-today:${attendanceDate}:${summary.lateToday}`,
          severity: 'warning',
          title: `${summary.lateToday} Peserta Terlambat Hari Ini`,
          description:
            'Terdapat presensi masuk melewati batas toleransi keterlambatan.',
          href: '/admin/presensi',
          actionLabel: 'Detail Presensi',
        });
      }

      const forgotToday = summary.forgotCheckOutToday ?? 0;
      const forgotPrev = summary.forgotCheckOutPreviousCount ?? 0;
      if (forgotToday > 0 || forgotPrev > 0) {
        const totalForgot = forgotToday + forgotPrev;
        nextItems.push({
          id: 'forgot-checkout',
          signature: `forgot-checkout:${attendanceDate}:${forgotToday}:${forgotPrev}`,
          severity: 'warning',
          title: `${totalForgot} Catatan Belum Presensi Pulang`,
          description:
            forgotToday > 0 && forgotPrev > 0
              ? `${forgotToday} peserta hari ini belum check-out dan ${forgotPrev} catatan hari sebelumnya belum ditutup.`
              : forgotToday > 0
                ? `${forgotToday} peserta sudah masuk hari ini dan belum presensi pulang melewati jam kerja.`
                : `${forgotPrev} catatan presensi hari sebelumnya belum memiliki jam pulang.`,
          href: '/admin/presensi',
          actionLabel: 'Cek Presensi',
        });
      }

      if (unregistered && unregistered.total > 0) {
        nextItems.push({
          id: 'unregistered-faces',
          signature: `unregistered-faces:${unregistered.total}`,
          severity: 'warning',
          title: `${unregistered.total} Peserta Aktif Belum Daftar Wajah`,
          description:
            'Peserta belum dapat melakukan presensi sebelum mendaftarkan wajah.',
          href: '/admin/peserta',
          actionLabel: 'Kelola Peserta',
        });
      }

      setItems(nextItems);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setItems([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications, pathname]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void loadNotifications();
    }, 60_000);

    const handleRefreshEvent = () => {
      void loadNotifications();
    };

    window.addEventListener(
      'mp:admin-notifications-refresh',
      handleRefreshEvent,
    );
    window.addEventListener('focus', handleRefreshEvent);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener(
        'mp:admin-notifications-refresh',
        handleRefreshEvent,
      );
      window.removeEventListener('focus', handleRefreshEvent);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open || items.length === 0) return;

    setSeenKeys((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const item of items) {
        if (!next.has(item.signature)) {
          next.add(item.signature);
          changed = true;
        }
      }
      if (!changed) return prev;
      writeSeenSignatures(next);
      return next;
    });
  }, [open, items]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const unreadCount = useMemo(
    () => items.filter((item) => !seenKeys.has(item.signature)).length,
    [items, seenKeys],
  );
  const badgeText = unreadCount > 9 ? '9+' : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) void loadNotifications();
            return next;
          });
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifikasi penting (${unreadCount} belum dibaca)`
            : 'Notifikasi penting'
        }
        title="Notifikasi penting"
        className="relative inline-flex size-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer"
      >
        <IconBell className="size-4.5" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-[var(--color-accent)] text-white text-[10px] font-semibold leading-4 text-center tabular-nums">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Daftar notifikasi penting admin"
          className="absolute right-0 mt-2 w-80 sm:w-96 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-white shadow-[var(--shadow-modal)] z-50 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--color-border)] bg-slate-50/70">
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                Notifikasi Penting
              </p>
              <p className="text-xs text-[var(--color-text-muted)]">
                {items.length > 0
                  ? `${items.length} info aktif · sudah dilihat`
                  : 'Semua kondisi terpantau normal'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadNotifications()}
              disabled={loading}
              className="text-xs font-medium text-[var(--color-accent-text)] hover:underline disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Memuat...' : 'Segarkan'}
            </button>
          </div>

          {items.length === 0 ? (
            <div className="px-4 py-6 text-center space-y-1.5">
              <span className="inline-flex size-9 items-center justify-center rounded-full bg-[var(--color-success-bg)] text-[var(--color-success)]">
                <IconCheckCircle className="size-4.5" />
              </span>
              <p className="text-sm font-medium text-[var(--color-text-primary)]">
                Tidak ada notifikasi penting
              </p>
              <p className="text-xs text-[var(--color-text-muted)]">
                Tidak ada izin menunggu peninjauan atau kendala presensi hari ini.
              </p>
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-[var(--color-border)]">
              {items.map((item) => {
                const style = SEVERITY_STYLES[item.severity];
                const ItemIcon = style.icon;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate(item.href);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[var(--color-bg-subtle)] transition-colors flex items-start gap-3 cursor-pointer"
                    >
                      <span
                        className={[
                          'mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full',
                          style.badge,
                        ].join(' ')}
                      >
                        <ItemIcon className="size-3.5" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-medium text-[var(--color-text-primary)] leading-snug">
                          {item.title}
                        </p>
                        <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                          {item.description}
                        </p>
                        <span className="inline-block text-xs font-medium text-[var(--color-accent-text)] pt-0.5">
                          {item.actionLabel} →
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
