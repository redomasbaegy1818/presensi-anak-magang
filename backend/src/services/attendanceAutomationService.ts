import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { getOrCreateAttendanceSetting } from '../repositories/settingsRepository.js';
import { getWibDateTimeParts, parseHhMmToMinutes } from '../utils/dateWib.js';

const AUTO_ABSENT_NOTE = 'Tidak melakukan presensi masuk (Alpha otomatis).';
const SCHEDULER_INTERVAL_MS = 15 * 60 * 1000;

function shiftDateStr(dateStr: string, offsetDays: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00.000Z`) + offsetDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function isWeekendDateStr(dateStr: string): boolean {
  const day = new Date(`${dateStr}T00:00:00.000Z`).getUTCDay();
  return day === 0 || day === 6;
}

export async function markAbsentForWorkingDate(
  targetDateStr: string,
): Promise<number> {
  if (isWeekendDateStr(targetDateStr)) {
    return 0;
  }

  const targetDate = new Date(`${targetDateStr}T00:00:00.000Z`);
  const candidates = await prisma.participant.findMany({
    where: {
      status: 'ACTIVE',
      faceTemplate: { isNot: null },
      internshipStartDate: { lte: targetDate },
      internshipEndDate: { gte: targetDate },
      attendances: {
        none: { attendanceDate: targetDate },
      },
      permissionRequests: {
        none: {
          status: 'APPROVED',
          startDate: { lte: targetDate },
          endDate: { gte: targetDate },
        },
      },
    },
    select: { id: true },
  });

  if (candidates.length === 0) {
    return 0;
  }

  const result = await prisma.attendance.createMany({
    data: candidates.map((p) => ({
      participantId: p.id,
      attendanceDate: targetDate,
      status: 'ABSENT',
      verificationStatus: 'FAILED',
      isCorrected: false,
      notes: AUTO_ABSENT_NOTE,
    })),
    skipDuplicates: true,
  });

  return result.count;
}

/**
 * Marks unexcused active participants as ABSENT for recent past working days
 * and for today once `workEndTime` (WIB) has passed.
 */
export async function runDailyAutoAbsent(
  now: Date = new Date(),
): Promise<{ markedCount: number; datesChecked: string[] }> {
  const setting = await getOrCreateAttendanceSetting();
  const wib = getWibDateTimeParts(now, env.OFFICE_TIMEZONE);
  const workEndMin = parseHhMmToMinutes(setting.workEndTime);

  const candidateDates: string[] = [
    shiftDateStr(wib.dateStr, -3),
    shiftDateStr(wib.dateStr, -2),
    shiftDateStr(wib.dateStr, -1),
  ];

  if (wib.minutesOfDay > workEndMin) {
    candidateDates.push(wib.dateStr);
  }

  let markedCount = 0;
  for (const dateStr of candidateDates) {
    markedCount += await markAbsentForWorkingDate(dateStr);
  }

  return { markedCount, datesChecked: candidateDates };
}

export function startAttendanceAutomationScheduler(): () => void {
  const runSafely = () => {
    void runDailyAutoAbsent().then(
      ({ markedCount }) => {
        if (markedCount > 0) {
          console.log(
            `[Auto-Alpha] Menandai ${markedCount} catatan Alpha otomatis.`,
          );
        }
      },
      (err: unknown) => {
        console.error('[Auto-Alpha] Gagal menjalankan pengecekan Alpha:', err);
      },
    );
  };

  const startupTimer = setTimeout(runSafely, 5_000);
  startupTimer.unref();

  const interval = setInterval(runSafely, SCHEDULER_INTERVAL_MS);
  interval.unref();

  return () => {
    clearTimeout(startupTimer);
    clearInterval(interval);
  };
}
