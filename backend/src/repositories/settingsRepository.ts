import { prisma } from '../lib/prisma.js';

export const DEFAULT_ATTENDANCE_SETTING = {
  checkInStartTime: '06:00',
  workStartTime: '08:00',
  lateToleranceMinutes: 10,
  workEndTime: '17:00',
  checkOutEndTime: '21:00',
  faceMatchThreshold: 0.5,
  saveEvidence: true,
  requireLocation: false,
  officeLatitude: null as number | null,
  officeLongitude: null as number | null,
  officeRadiusMeters: 150,
};

const SETTING_CACHE_TTL_MS = 30_000;
type AttendanceSettingRow = Awaited<ReturnType<typeof prisma.attendanceSetting.upsert>>;
let cachedSetting: { expiresAt: number; value: AttendanceSettingRow } | null = null;

export async function getOrCreateAttendanceSetting() {
  const now = Date.now();
  if (cachedSetting && cachedSetting.expiresAt > now) {
    return cachedSetting.value;
  }

  const existing = await prisma.attendanceSetting.findUnique({
    where: { id: 1 },
  });
  const value =
    existing ??
    (await prisma.attendanceSetting.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        ...DEFAULT_ATTENDANCE_SETTING,
      },
      update: {},
    }));

  cachedSetting = { expiresAt: now + SETTING_CACHE_TTL_MS, value };
  return value;
}

export async function getAttendanceSettingForAdmin() {
  await getOrCreateAttendanceSetting();
  return prisma.attendanceSetting.findUniqueOrThrow({
    where: { id: 1 },
    select: {
      checkInStartTime: true,
      workStartTime: true,
      lateToleranceMinutes: true,
      workEndTime: true,
      checkOutEndTime: true,
      saveEvidence: true,
      requireLocation: true,
      officeLatitude: true,
      officeLongitude: true,
      officeRadiusMeters: true,
      updatedAt: true,
      updatedBy: {
        select: {
          username: true,
          email: true,
        },
      },
    },
  });
}

export interface UpdateAttendanceSettingInput {
  checkInStartTime: string;
  workStartTime: string;
  lateToleranceMinutes: number;
  workEndTime: string;
  checkOutEndTime: string;
  saveEvidence: boolean;
  requireLocation: boolean;
  officeLatitude: number | null;
  officeLongitude: number | null;
  officeRadiusMeters: number;
  updatedById: string;
}

export async function updateAttendanceSettingByAdmin(
  input: UpdateAttendanceSettingInput,
) {
  await getOrCreateAttendanceSetting();
  cachedSetting = null;
  return prisma.attendanceSetting.update({
    where: { id: 1 },
    data: {
      checkInStartTime: input.checkInStartTime,
      workStartTime: input.workStartTime,
      lateToleranceMinutes: input.lateToleranceMinutes,
      workEndTime: input.workEndTime,
      checkOutEndTime: input.checkOutEndTime,
      saveEvidence: input.saveEvidence,
      requireLocation: input.requireLocation,
      officeLatitude: input.officeLatitude,
      officeLongitude: input.officeLongitude,
      officeRadiusMeters: input.officeRadiusMeters,
      updatedById: input.updatedById,
    },
    select: {
      checkInStartTime: true,
      workStartTime: true,
      lateToleranceMinutes: true,
      workEndTime: true,
      checkOutEndTime: true,
      saveEvidence: true,
      requireLocation: true,
      officeLatitude: true,
      officeLongitude: true,
      officeRadiusMeters: true,
      updatedAt: true,
      updatedBy: {
        select: {
          username: true,
          email: true,
        },
      },
    },
  });
}
