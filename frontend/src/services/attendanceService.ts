import type {
  AttendanceActionType,
  AttendanceMarkResponse,
  AttendanceRecordItem,
  CreatePermissionPayload,
  PermissionRequestItem,
  ReportExportFormat,
  TodayAttendanceSummary,
} from '../types/domain.ts';
import { apiRequest, downloadApiFile } from './apiClient.ts';

export function getTodayAttendance(): Promise<TodayAttendanceSummary> {
  return apiRequest<TodayAttendanceSummary>('/participant/attendance/today');
}

export function markAttendanceFrame(
  frames: Blob[],
  challengeId: string,
  type?: AttendanceActionType,
  coords?: { latitude: number; longitude: number },
): Promise<AttendanceMarkResponse> {
  const formData = new FormData();
  formData.append('challengeId', challengeId);
  frames.forEach((frame, index) => {
    formData.append('images', frame, `frame-${index}.jpg`);
  });
  if (type) {
    formData.append('type', type);
  }
  if (coords) {
    formData.append('latitude', String(coords.latitude));
    formData.append('longitude', String(coords.longitude));
  }

  return apiRequest<AttendanceMarkResponse>('/participant/attendance/mark', {
    method: 'POST',
    body: formData,
    timeoutMs: 35_000,
  });
}

export function getParticipantAttendanceHistory(
  month?: string,
): Promise<{ records: AttendanceRecordItem[] }> {
  const query = month ? `?month=${encodeURIComponent(month)}` : '';
  return apiRequest<{ records: AttendanceRecordItem[] }>(
    `/participant/attendance/history${query}`,
  );
}

export function downloadParticipantReportFile(
  format: ReportExportFormat,
  month?: string,
): Promise<{ blob: Blob; filename: string }> {
  const qs = new URLSearchParams({ format });
  if (month) {
    qs.set('month', month);
  }

  return downloadApiFile(
    `/participant/attendance/report/export?${qs.toString()}`,
    `laporan-presensi-saya.${format}`,
  );
}

export function getParticipantPermissions(): Promise<{
  permissions: PermissionRequestItem[];
}> {
  return apiRequest<{ permissions: PermissionRequestItem[] }>(
    '/participant/permissions',
  );
}

export function createParticipantPermission(
  payload: CreatePermissionPayload,
): Promise<{ permission: PermissionRequestItem; message: string }> {
  return apiRequest<{ permission: PermissionRequestItem; message: string }>(
    '/participant/permissions',
    {
      method: 'POST',
      body: payload,
    },
  );
}
