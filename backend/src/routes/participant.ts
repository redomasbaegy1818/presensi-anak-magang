import { Router } from 'express';
import {
  handleCancelParticipantRegistration,
  handleCreateParticipantPermission,
  handleExportParticipantReport,
  handleGetAttendanceHistory,
  handleGetParticipantProfile,
  handleGetTodayAttendance,
  handleListParticipantPermissions,
  handleMarkAttendance,
  handleRegisterParticipantFace,
  handleVerifyParticipantFace,
} from '../controllers/participantController.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import { faceRateLimiter } from '../middleware/rateLimiter.js';
import { uploadSingleFaceImage } from '../middleware/uploadMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  attendanceHistoryQuerySchema,
  attendanceMarkBodySchema,
  participantReportExportQuerySchema,
} from '../validation/attendanceSchemas.js';
import { participantCreatePermissionSchema } from '../validation/permissionSchemas.js';

export const participantRouter = Router();

participantRouter.use(requireAuth, requireRole('PARTICIPANT'));

participantRouter.get('/profile', asyncHandler(handleGetParticipantProfile));
participantRouter.delete(
  '/registration',
  asyncHandler(handleCancelParticipantRegistration),
);

participantRouter.post(
  '/face/register',
  faceRateLimiter,
  uploadSingleFaceImage,
  asyncHandler(handleRegisterParticipantFace),
);
participantRouter.post(
  '/face/verify',
  faceRateLimiter,
  uploadSingleFaceImage,
  asyncHandler(handleVerifyParticipantFace),
);

participantRouter.get(
  '/attendance/today',
  asyncHandler(handleGetTodayAttendance),
);
participantRouter.post(
  '/attendance/mark',
  faceRateLimiter,
  uploadSingleFaceImage,
  validateRequest({ body: attendanceMarkBodySchema }),
  asyncHandler(handleMarkAttendance),
);
participantRouter.get(
  '/attendance/history',
  validateRequest({ query: attendanceHistoryQuerySchema }),
  asyncHandler(handleGetAttendanceHistory),
);
participantRouter.get(
  '/attendance/report/export',
  validateRequest({ query: participantReportExportQuerySchema }),
  asyncHandler(handleExportParticipantReport),
);

participantRouter.get(
  '/permissions',
  asyncHandler(handleListParticipantPermissions),
);
participantRouter.post(
  '/permissions',
  validateRequest({ body: participantCreatePermissionSchema }),
  asyncHandler(handleCreateParticipantPermission),
);
