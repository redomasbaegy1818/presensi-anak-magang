import type { AttendanceStatus } from '@prisma/client';

export type ApprovedPermissionKind = 'IZIN' | 'SAKIT';

export function getApprovedPermissionKind(
  status: AttendanceStatus,
  notes?: string | null,
): ApprovedPermissionKind | null {
  if (status !== 'ABSENT' || !notes) return null;
  const normalized = notes.trim().toLowerCase();
  if (normalized.startsWith('sakit disetujui')) return 'SAKIT';
  if (normalized.startsWith('izin disetujui')) return 'IZIN';
  return null;
}

export function formatAttendanceDisplayStatus(
  status: AttendanceStatus,
  notes?: string | null,
): string {
  switch (status) {
    case 'PRESENT':
      return 'Hadir';
    case 'LATE':
      return 'Terlambat';
    case 'ABSENT': {
      const perm = getApprovedPermissionKind(status, notes);
      if (perm === 'SAKIT') return 'Sakit';
      if (perm === 'IZIN') return 'Izin';
      return 'Tidak Hadir';
    }
  }
}
