const OFFICE_TIMEZONE = 'Asia/Jakarta';

const DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: OFFICE_TIMEZONE,
});

const TIME_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: OFFICE_TIMEZONE,
});

export function formatTanggalId(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '—';
  return DATE_FORMATTER.format(date);
}

export function formatWaktuWib(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return `${TIME_FORMATTER.format(date)} WIB`;
}

export function toWibHhMm(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return TIME_FORMATTER.format(date).replace('.', ':');
}

export function formatDateTimeWib(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return `${DATE_FORMATTER.format(date)}, ${TIME_FORMATTER.format(date)} WIB`;
}

export function formatParticipantStatus(status: 'ACTIVE' | 'INACTIVE'): string {
  return status === 'ACTIVE' ? 'Aktif' : 'Nonaktif';
}

export type ApprovedPermissionKind = 'IZIN' | 'SAKIT';

export function getApprovedPermissionKind(
  status: 'PRESENT' | 'LATE' | 'ABSENT',
  notes?: string | null,
  permissionType?: ApprovedPermissionKind | null,
): ApprovedPermissionKind | null {
  if (status !== 'ABSENT') return null;
  if (permissionType) return permissionType;
  if (!notes) return null;
  const normalized = notes.trim().toLowerCase();
  if (normalized.startsWith('sakit disetujui')) return 'SAKIT';
  if (normalized.startsWith('izin disetujui')) return 'IZIN';
  return null;
}

export function formatAttendanceDisplay(row: {
  status: 'PRESENT' | 'LATE' | 'ABSENT';
  notes?: string | null;
  permissionType?: ApprovedPermissionKind | null;
}): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'info';
} {
  switch (row.status) {
    case 'PRESENT':
      return { label: 'Hadir', tone: 'success' };
    case 'LATE':
      return { label: 'Terlambat', tone: 'warning' };
    case 'ABSENT': {
      const perm = getApprovedPermissionKind(
        row.status,
        row.notes,
        row.permissionType,
      );
      if (perm === 'SAKIT') return { label: 'Sakit', tone: 'info' };
      if (perm === 'IZIN') return { label: 'Izin', tone: 'info' };
      return { label: 'Tidak Hadir', tone: 'danger' };
    }
  }
}

export function formatAttendanceStatus(
  status: 'PRESENT' | 'LATE' | 'ABSENT',
): string {
  switch (status) {
    case 'PRESENT':
      return 'Hadir';
    case 'LATE':
      return 'Terlambat';
    case 'ABSENT':
      return 'Tidak Hadir';
  }
}

export function formatVerificationStatus(
  status: 'VERIFIED' | 'FAILED' | 'MANUAL_OVERRIDE',
): string {
  switch (status) {
    case 'VERIFIED':
      return 'Terverifikasi Wajah';
    case 'FAILED':
      return 'Gagal Verifikasi';
    case 'MANUAL_OVERRIDE':
      return 'Koreksi Admin';
  }
}
