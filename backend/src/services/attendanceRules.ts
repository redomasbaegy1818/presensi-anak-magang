import type { AttendanceStatus } from '@prisma/client';
import { AppError } from '../utils/appError.js';
import { parseHhMmToMinutes } from '../utils/dateWib.js';

export interface AttendanceRuleConfig {
  checkInStartTime: string;
  workStartTime: string;
  lateToleranceMinutes: number;
  workEndTime: string;
  checkOutEndTime: string;
}

export interface GeofenceConfig {
  requireLocation: boolean;
  officeLatitude: number | null;
  officeLongitude: number | null;
  officeRadiusMeters: number;
}

export interface PublicAttendanceRules {
  checkInStartTime: string;
  workStartTime: string;
  lateToleranceMinutes: number;
  workEndTime: string;
  checkOutEndTime: string;
  requireLocation: boolean;
  officeLatitude: number | null;
  officeLongitude: number | null;
  officeRadiusMeters: number;
}

export interface AttendanceRuleValidationIssue {
  field: keyof AttendanceRuleConfig;
  message: string;
}

const HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
export const MIN_LATE_TOLERANCE_MINUTES = 0;
export const MAX_LATE_TOLERANCE_MINUTES = 180;

export function toPublicAttendanceRules(
  setting: AttendanceRuleConfig & Partial<GeofenceConfig>,
): PublicAttendanceRules {
  return {
    checkInStartTime: setting.checkInStartTime,
    workStartTime: setting.workStartTime,
    lateToleranceMinutes: setting.lateToleranceMinutes,
    workEndTime: setting.workEndTime,
    checkOutEndTime: setting.checkOutEndTime,
    requireLocation: setting.requireLocation ?? false,
    officeLatitude: setting.officeLatitude ?? null,
    officeLongitude: setting.officeLongitude ?? null,
    officeRadiusMeters: setting.officeRadiusMeters ?? 150,
  };
}

export function validateAttendanceRuleLogic(
  input: AttendanceRuleConfig,
): AttendanceRuleValidationIssue[] {
  const issues: AttendanceRuleValidationIssue[] = [];

  const timeFields: Array<{
    field: Exclude<keyof AttendanceRuleConfig, 'lateToleranceMinutes'>;
    label: string;
  }> = [
    { field: 'checkInStartTime', label: 'Jam buka presensi masuk' },
    { field: 'workStartTime', label: 'Jam masuk kantor' },
    { field: 'workEndTime', label: 'Jam pulang kantor' },
    { field: 'checkOutEndTime', label: 'Batas akhir check-out' },
  ];

  let allTimesValid = true;
  for (const { field, label } of timeFields) {
    if (!HH_MM_REGEX.test(input[field])) {
      allTimesValid = false;
      issues.push({
        field,
        message: `${label} harus berformat HH:mm yang valid (00:00–23:59).`,
      });
    }
  }

  if (
    !Number.isInteger(input.lateToleranceMinutes) ||
    input.lateToleranceMinutes < MIN_LATE_TOLERANCE_MINUTES ||
    input.lateToleranceMinutes > MAX_LATE_TOLERANCE_MINUTES
  ) {
    issues.push({
      field: 'lateToleranceMinutes',
      message: `Toleransi keterlambatan harus antara ${MIN_LATE_TOLERANCE_MINUTES} hingga ${MAX_LATE_TOLERANCE_MINUTES} menit.`,
    });
  }

  if (!allTimesValid) {
    return issues;
  }

  const checkInStartMin = parseHhMmToMinutes(input.checkInStartTime);
  const workStartMin = parseHhMmToMinutes(input.workStartTime);
  const workEndMin = parseHhMmToMinutes(input.workEndTime);
  const checkOutEndMin = parseHhMmToMinutes(input.checkOutEndTime);

  if (checkInStartMin > workStartMin) {
    issues.push({
      field: 'checkInStartTime',
      message:
        'Jam buka presensi masuk tidak boleh lebih lambat dari jam masuk kantor.',
    });
  }

  if (workStartMin >= workEndMin) {
    issues.push({
      field: 'workEndTime',
      message: 'Jam pulang kantor harus lebih lambat dari jam masuk kantor.',
    });
  } else if (
    Number.isInteger(input.lateToleranceMinutes) &&
    input.lateToleranceMinutes >= MIN_LATE_TOLERANCE_MINUTES &&
    workStartMin + input.lateToleranceMinutes >= workEndMin
  ) {
    issues.push({
      field: 'lateToleranceMinutes',
      message:
        'Jam masuk ditambah toleransi keterlambatan harus lebih awal dari jam pulang kantor.',
    });
  }

  if (checkOutEndMin < workEndMin) {
    issues.push({
      field: 'checkOutEndTime',
      message:
        'Batas akhir check-out tidak boleh lebih awal dari jam pulang kantor.',
    });
  }

  return issues;
}

export function evaluateCheckInStatusByRules(
  rules: AttendanceRuleConfig,
  minutesOfDay: number,
): AttendanceStatus {
  const checkInStartMin = parseHhMmToMinutes(rules.checkInStartTime);
  const workStartMin = parseHhMmToMinutes(rules.workStartTime);
  const lateDeadlineMin = workStartMin + rules.lateToleranceMinutes;
  const workEndMin = parseHhMmToMinutes(rules.workEndTime);

  if (minutesOfDay < checkInStartMin) {
    throw AppError.badRequest(
      `Presensi masuk belum dibuka. Layanan dibuka mulai pukul ${rules.checkInStartTime} WIB.`,
      'BEFORE_ATTENDANCE_START',
    );
  }

  if (minutesOfDay > workEndMin) {
    throw AppError.badRequest(
      `Batas waktu presensi masuk telah berakhir pada pukul ${rules.workEndTime} WIB.`,
      'AFTER_ATTENDANCE_END',
    );
  }

  return minutesOfDay <= lateDeadlineMin ? 'PRESENT' : 'LATE';
}

export function assertCheckOutWithinRules(
  rules: AttendanceRuleConfig,
  minutesOfDay: number,
): void {
  const checkOutEndMin = parseHhMmToMinutes(rules.checkOutEndTime);
  if (minutesOfDay > checkOutEndMin) {
    throw AppError.badRequest(
      `Batas waktu presensi pulang telah berakhir pada pukul ${rules.checkOutEndTime} WIB.`,
      'AFTER_ATTENDANCE_END',
    );
  }
}

export const MIN_OFFICE_RADIUS_METERS = 25;
export const MAX_OFFICE_RADIUS_METERS = 5000;
export const DEFAULT_OFFICE_RADIUS_METERS = 150;

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const a =
    sinDLat * sinDLat +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export interface GeofenceRuleValidationIssue {
  field: keyof GeofenceConfig;
  message: string;
}

export function validateGeofenceRuleLogic(input: {
  requireLocation: boolean;
  officeLatitude: number | null | undefined;
  officeLongitude: number | null | undefined;
  officeRadiusMeters: number;
}): GeofenceRuleValidationIssue[] {
  const issues: GeofenceRuleValidationIssue[] = [];

  if (
    !Number.isInteger(input.officeRadiusMeters) ||
    input.officeRadiusMeters < MIN_OFFICE_RADIUS_METERS ||
    input.officeRadiusMeters > MAX_OFFICE_RADIUS_METERS
  ) {
    issues.push({
      field: 'officeRadiusMeters',
      message: `Radius kantor harus berupa bilangan bulat antara ${MIN_OFFICE_RADIUS_METERS} hingga ${MAX_OFFICE_RADIUS_METERS} meter.`,
    });
  }

  const hasLat = input.officeLatitude !== null && input.officeLatitude !== undefined;
  const hasLon = input.officeLongitude !== null && input.officeLongitude !== undefined;

  if (hasLat !== hasLon) {
    issues.push({
      field: hasLat ? 'officeLongitude' : 'officeLatitude',
      message: 'Koordinat latitude dan longitude kantor harus diisi berpasangan.',
    });
  }

  if (
    hasLat &&
    (!Number.isFinite(input.officeLatitude) ||
      input.officeLatitude! < -90 ||
      input.officeLatitude! > 90)
  ) {
    issues.push({
      field: 'officeLatitude',
      message: 'Latitude kantor harus berada di antara -90 hingga 90.',
    });
  }

  if (
    hasLon &&
    (!Number.isFinite(input.officeLongitude) ||
      input.officeLongitude! < -180 ||
      input.officeLongitude! > 180)
  ) {
    issues.push({
      field: 'officeLongitude',
      message: 'Longitude kantor harus berada di antara -180 hingga 180.',
    });
  }

  if (input.requireLocation && (!hasLat || !hasLon)) {
    issues.push({
      field: 'officeLatitude',
      message:
        'Titik koordinat kantor wajib diisi sebelum mengaktifkan validasi lokasi GPS.',
    });
  }

  return issues;
}

export interface AttendanceLocationEvaluation {
  distanceMeters: number | null;
  isOutsideLocation: boolean;
}

export function evaluateAttendanceOfficeLocation(
  config: GeofenceConfig,
  coords: { latitude?: number; longitude?: number },
): AttendanceLocationEvaluation {
  const hasUserCoords =
    typeof coords.latitude === 'number' &&
    Number.isFinite(coords.latitude) &&
    typeof coords.longitude === 'number' &&
    Number.isFinite(coords.longitude);

  const hasOfficeCoords =
    typeof config.officeLatitude === 'number' &&
    Number.isFinite(config.officeLatitude) &&
    typeof config.officeLongitude === 'number' &&
    Number.isFinite(config.officeLongitude);

  if (!config.requireLocation) {
    if (hasUserCoords && hasOfficeCoords) {
      return {
        distanceMeters: Math.round(
          calculateDistanceMeters(
            coords.latitude!,
            coords.longitude!,
            config.officeLatitude!,
            config.officeLongitude!,
          ),
        ),
        isOutsideLocation: false,
      };
    }
    return { distanceMeters: null, isOutsideLocation: false };
  }

  if (!hasOfficeCoords) {
    throw AppError.badRequest(
      'Titik lokasi kantor belum dikonfigurasi oleh admin.',
      'OFFICE_LOCATION_NOT_CONFIGURED',
    );
  }

  if (!hasUserCoords) {
    throw AppError.badRequest(
      'Lokasi GPS wajib diaktifkan untuk melakukan presensi.',
      'LOCATION_REQUIRED',
    );
  }

  const distanceMeters = Math.round(
    calculateDistanceMeters(
      coords.latitude!,
      coords.longitude!,
      config.officeLatitude!,
      config.officeLongitude!,
    ),
  );

  return {
    distanceMeters,
    isOutsideLocation: distanceMeters > config.officeRadiusMeters,
  };
}
