import type { Request, Response } from 'express';
import { findParticipantByUserId } from '../repositories/participantRepository.js';
import {
  exportParticipantAttendanceReport,
  type ExportFormat,
} from '../services/adminReportService.js';
import {
  getParticipantAttendanceHistory,
  getParticipantTodayAttendance,
  markParticipantAttendance,
  type AttendanceActionType,
} from '../services/attendanceService.js';
import {
  registerParticipantFace,
  verifyParticipantFace,
} from '../services/faceVerificationService.js';
import {
  getParticipantPermissionsList,
  submitParticipantPermission,
} from '../services/permissionService.js';
import { cancelIncompleteParticipantRegistration } from '../services/authService.js';
import { AppError } from '../utils/appError.js';
import { clearSessionCookie } from '../utils/cookies.js';
import type { ParticipantCreatePermissionInput } from '../validation/permissionSchemas.js';

export async function handleGetParticipantProfile(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser) {
    throw AppError.unauthorized();
  }

  const participant = await findParticipantByUserId(req.authUser.userId);
  if (!participant) {
    throw AppError.notFound('Profil peserta tidak ditemukan.');
  }

  res.status(200).json({
    profile: {
      id: participant.id,
      fullName: participant.fullName,
      nimNis: participant.nimNis,
      universitySchool: participant.universitySchool,
      major: participant.major,
      division: participant.division,
      phone: participant.phone,
      email: participant.user.email,
      internshipStartDate: participant.internshipStartDate.toISOString().slice(0, 10),
      internshipEndDate: participant.internshipEndDate.toISOString().slice(0, 10),
      status: participant.status,
      faceRegistered: Boolean(participant.faceTemplate),
      faceRegisteredAt: participant.faceTemplate?.registeredAt.toISOString() ?? null,
    },
  });
}

export async function handleRegisterParticipantFace(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser?.participant) {
    throw AppError.forbidden('Akun peserta tidak ditemukan.');
  }
  if (!req.file) {
    throw AppError.badRequest('Gambar wajah wajib dikirimkan.', 'IMAGE_REQUIRED');
  }

  const outcome = await registerParticipantFace(
    req.authUser.participant.id,
    req.file.buffer,
    req.file.mimetype,
    req.file.originalname,
  );

  res.status(200).json(outcome);
}

export async function handleVerifyParticipantFace(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser?.participant) {
    throw AppError.forbidden('Akun peserta tidak ditemukan.');
  }
  if (!req.file) {
    throw AppError.badRequest('Gambar wajah wajib dikirimkan.', 'IMAGE_REQUIRED');
  }

  const outcome = await verifyParticipantFace(
    req.authUser.participant.id,
    req.file.buffer,
    req.file.mimetype,
    req.file.originalname,
  );

  res.status(200).json(outcome);
}

export async function handleGetTodayAttendance(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser?.participant) {
    throw AppError.forbidden('Akun peserta tidak ditemukan.');
  }

  const summary = await getParticipantTodayAttendance(req.authUser.participant.id);
  res.status(200).json(summary);
}

export async function handleMarkAttendance(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser?.participant) {
    throw AppError.forbidden('Akun peserta tidak ditemukan.');
  }
  if (!req.file) {
    throw AppError.badRequest('Gambar wajah wajib dikirimkan.', 'IMAGE_REQUIRED');
  }

  const body = req.body as {
    type?: AttendanceActionType;
    latitude?: number;
    longitude?: number;
  };
  const result = await markParticipantAttendance(
    req.authUser.participant.id,
    req.file.buffer,
    req.file.mimetype,
    req.file.originalname,
    {
      requestedType: body.type,
      latitude: body.latitude,
      longitude: body.longitude,
    },
  );

  res.status(result.recorded ? 201 : 200).json(result);
}

export async function handleGetAttendanceHistory(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser?.participant) {
    throw AppError.forbidden('Akun peserta tidak ditemukan.');
  }

  const month = (req.query as { month?: string }).month;
  const records = await getParticipantAttendanceHistory(
    req.authUser.participant.id,
    month,
  );

  res.status(200).json({ records });
}

export async function handleExportParticipantReport(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser?.participant) {
    throw AppError.forbidden('Akun peserta tidak ditemukan.');
  }

  const { format, month } = req.query as {
    format: ExportFormat;
    month?: string;
  };
  const { buffer, mimeType, filename } = await exportParticipantAttendanceReport(
    req.authUser.participant.id,
    format,
    month,
  );

  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(buffer);
}

export async function handleListParticipantPermissions(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser?.participant) {
    throw AppError.forbidden('Akun peserta tidak ditemukan.');
  }

  const result = await getParticipantPermissionsList(
    req.authUser.participant.id,
  );
  res.status(200).json(result);
}

export async function handleCreateParticipantPermission(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser?.participant) {
    throw AppError.forbidden('Akun peserta tidak ditemukan.');
  }

  const body = req.body as ParticipantCreatePermissionInput;
  const result = await submitParticipantPermission(
    req.authUser.participant.id,
    body,
  );
  res.status(201).json(result);
}

export async function handleCancelParticipantRegistration(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser?.participant) {
    throw AppError.forbidden('Akun peserta tidak ditemukan.');
  }

  const result = await cancelIncompleteParticipantRegistration(
    req.authUser.participant.id,
  );
  clearSessionCookie(res);
  res.status(200).json(result);
}
