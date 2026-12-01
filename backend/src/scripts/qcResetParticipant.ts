import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { deletePrivateEvidenceFile } from '../services/evidenceStorageService.js';
import { getWibDateTimeParts } from '../utils/dateWib.js';

function printUsage(): void {
  console.error(
    [
      'Penggunaan:',
      '  npm run qc:reset-presensi <email-atau-nim>   (hapus presensi hari ini saja)',
      '  npm run qc:hapus-akun <email-atau-nim>       (hapus akun & seluruh riwayat presensi)',
    ].join('\n'),
  );
}

async function main() {
  if (env.NODE_ENV === 'production') {
    console.error(
      'Skrip QC tidak boleh dijalankan pada mode NODE_ENV=production.',
    );
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const deleteAccount = args.some(
    (arg) => arg === '--hapus-akun' || arg === 'hapus-akun',
  );
  const identifier = args
    .find((arg) => arg !== '--hapus-akun' && arg !== 'hapus-akun')
    ?.trim();

  if (!identifier) {
    printUsage();
    process.exit(1);
  }

  const normalizedEmail = identifier.toLowerCase();
  const participant = await prisma.participant.findFirst({
    where: {
      OR: [
        { nimNis: identifier },
        { user: { email: normalizedEmail } },
      ],
    },
    select: {
      id: true,
      userId: true,
      fullName: true,
      nimNis: true,
      user: {
        select: {
          email: true,
        },
      },
    },
  });

  if (!participant) {
    console.error(`Peserta dengan email/NIM "${identifier}" tidak ditemukan.`);
    process.exit(1);
  }

  if (deleteAccount) {
    const evidences = await prisma.attendanceEvidence.findMany({
      where: {
        attendance: { participantId: participant.id },
      },
      select: { storageKey: true },
    });

    await prisma.$transaction(async (tx) => {
      await tx.attendanceCorrectionLog.deleteMany({
        where: { attendance: { participantId: participant.id } },
      });
      await tx.attendance.deleteMany({
        where: { participantId: participant.id },
      });
      await tx.permissionRequest.deleteMany({
        where: { participantId: participant.id },
      });
      await tx.participant.delete({
        where: { id: participant.id },
      });
      await tx.user.delete({
        where: { id: participant.userId },
      });
    });

    for (const ev of evidences) {
      await deletePrivateEvidenceFile(ev.storageKey);
    }

    console.log(
      `Akun peserta ${participant.fullName} (${participant.user.email} / ${participant.nimNis}) beserta seluruh data presensinya telah dihapus permanen.`,
    );
    return;
  }

  const wib = getWibDateTimeParts(new Date(), env.OFFICE_TIMEZONE);
  const todayAttendances = await prisma.attendance.findMany({
    where: {
      participantId: participant.id,
      attendanceDate: wib.attendanceDate,
    },
    select: {
      id: true,
      evidences: {
        select: { storageKey: true },
      },
    },
  });

  if (todayAttendances.length === 0) {
    console.log(
      `Tidak ada catatan presensi hari ini (${wib.dateStr}) untuk ${participant.fullName} (${participant.user.email}).`,
    );
    return;
  }

  const attendanceIds = todayAttendances.map((row) => row.id);
  const evidenceKeys = todayAttendances.flatMap((row) =>
    row.evidences.map((ev) => ev.storageKey),
  );

  await prisma.$transaction(async (tx) => {
    await tx.attendanceCorrectionLog.deleteMany({
      where: { attendanceId: { in: attendanceIds } },
    });
    await tx.attendance.deleteMany({
      where: { id: { in: attendanceIds } },
    });
  });

  for (const key of evidenceKeys) {
    await deletePrivateEvidenceFile(key);
  }

  console.log(
    `Presensi hari ini (${wib.dateStr}) untuk ${participant.fullName} (${participant.user.email}) berhasil direset. Akun & data wajah tetap utuh.`,
  );
}

main()
  .catch((err) => {
    console.error('Gagal menjalankan reset QC:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
