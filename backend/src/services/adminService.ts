import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { getOrCreateAttendanceSetting } from '../repositories/settingsRepository.js';
import { getWibDateTimeParts, parseHhMmToMinutes } from '../utils/dateWib.js';
import { getApprovedPermissionKind } from '../utils/attendanceStatusLabel.js';
import { toPublicAttendanceRules } from './attendanceRules.js';

export async function getAdminOverviewSummary(now: Date = new Date()) {
  const wib = getWibDateTimeParts(now, env.OFFICE_TIMEZONE);
  const todayDate = wib.attendanceDate;

  const [
    activeParticipants,
    presentToday,
    lateToday,
    excusedToday,
    activeAttendedToday,
    checkedOutToday,
    outsideLocationToday,
    pendingPermissions,
    forgotCheckOutPreviousCount,
    setting,
    recentRows,
    recentPermissions,
  ] = await Promise.all([
    prisma.participant.count({ where: { status: 'ACTIVE' } }),
    prisma.attendance.count({
      where: { attendanceDate: todayDate, status: 'PRESENT' },
    }),
    prisma.attendance.count({
      where: { attendanceDate: todayDate, status: 'LATE' },
    }),
    prisma.attendance.count({
      where: { attendanceDate: todayDate, status: 'ABSENT' },
    }),
    prisma.attendance.count({
      where: {
        attendanceDate: todayDate,
        status: { in: ['PRESENT', 'LATE'] },
        participant: { status: 'ACTIVE' },
      },
    }),
    prisma.attendance.count({
      where: {
        attendanceDate: todayDate,
        checkOutAt: { not: null },
      },
    }),
    prisma.attendance.count({
      where: {
        attendanceDate: todayDate,
        OR: [
          { checkInOutsideLocation: true },
          { checkOutOutsideLocation: true },
        ],
      },
    }),
    prisma.permissionRequest.count({
      where: { status: 'PENDING' },
    }),
    prisma.attendance.count({
      where: {
        attendanceDate: { lt: todayDate },
        checkInAt: { not: null },
        checkOutAt: null,
        status: { in: ['PRESENT', 'LATE'] },
      },
    }),
    getOrCreateAttendanceSetting(),
    prisma.attendance.findMany({
      where: { attendanceDate: todayDate },
      orderBy: [{ updatedAt: 'desc' }],
      take: 10,
      select: {
        id: true,
        participantId: true,
        attendanceDate: true,
        checkInAt: true,
        checkOutAt: true,
        checkInOutsideLocation: true,
        checkOutOutsideLocation: true,
        status: true,
        verificationStatus: true,
        isCorrected: true,
        notes: true,
        participant: {
          select: {
            fullName: true,
            nimNis: true,
            division: true,
          },
        },
      },
    }),
    prisma.permissionRequest.findMany({
      where: { status: 'PENDING' },
      orderBy: [{ createdAt: 'desc' }],
      take: 5,
      select: {
        id: true,
        participantId: true,
        type: true,
        startDate: true,
        endDate: true,
        reason: true,
        status: true,
        createdAt: true,
        participant: {
          select: {
            fullName: true,
            nimNis: true,
            division: true,
          },
        },
      },
    }),
  ]);

  const attendedToday = presentToday + lateToday;
  const notCheckedInToday = Math.max(0, activeParticipants - activeAttendedToday);
  const workEndMin = parseHhMmToMinutes(setting.workEndTime);
  const forgotCheckOutToday =
    wib.minutesOfDay >= workEndMin
      ? Math.max(0, activeAttendedToday - checkedOutToday)
      : 0;

  return {
    timezone: env.OFFICE_TIMEZONE,
    attendanceDate: wib.dateStr,
    rules: toPublicAttendanceRules(setting),
    summary: {
      activeParticipants,
      attendedToday,
      presentToday,
      lateToday,
      excusedToday,
      notCheckedInToday,
      checkedOutToday,
      outsideLocationToday,
      pendingPermissions,
      forgotCheckOutToday,
      forgotCheckOutPreviousCount,
    },
    recentAttendance: recentRows.map((row) => ({
      id: row.id,
      participantId: row.participantId,
      participantName: row.participant.fullName,
      nimNis: row.participant.nimNis,
      division: row.participant.division,
      attendanceDate: row.attendanceDate.toISOString().slice(0, 10),
      checkInAt: row.checkInAt?.toISOString() ?? null,
      checkOutAt: row.checkOutAt?.toISOString() ?? null,
      checkInOutsideLocation: row.checkInOutsideLocation,
      checkOutOutsideLocation: row.checkOutOutsideLocation,
      isOutsideLocation:
        row.checkInOutsideLocation || row.checkOutOutsideLocation,
      status: row.status,
      verificationStatus: row.verificationStatus,
      isCorrected: row.isCorrected,
      notes: row.notes ?? undefined,
      permissionType: getApprovedPermissionKind(row.status, row.notes),
    })),
    recentPermissions: recentPermissions.map((item) => ({
      id: item.id,
      participantId: item.participantId,
      participantName: item.participant.fullName,
      nimNis: item.participant.nimNis,
      division: item.participant.division,
      type: item.type,
      startDate: item.startDate.toISOString().slice(0, 10),
      endDate: item.endDate.toISOString().slice(0, 10),
      reason: item.reason,
      status: item.status,
      createdAt: item.createdAt.toISOString(),
    })),
    checkedAt: new Date().toISOString(),
  };
}
