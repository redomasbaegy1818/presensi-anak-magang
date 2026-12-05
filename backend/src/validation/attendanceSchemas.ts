import { z } from 'zod';

const optionalFiniteCoord = z.preprocess(
  (val) => {
    if (val === undefined || val === null || val === '') {
      return undefined;
    }
    const num = Number(val);
    return Number.isFinite(num) ? num : Number.NaN;
  },
  z
    .number({ invalid_type_error: 'Koordinat GPS tidak valid.' })
    .finite('Koordinat GPS tidak valid.')
    .optional(),
);

export const livenessChallengeQuerySchema = z.object({
  purpose: z.enum(['ATTENDANCE', 'FACE_REGISTRATION']).default('ATTENDANCE'),
});

export const faceRegisterBodySchema = z.object({
  challengeId: z
    .string({ required_error: 'Sesi pemeriksaan wajah wajib disertakan.' })
    .trim()
    .uuid('Sesi pemeriksaan wajah tidak valid.'),
});

export const attendanceMarkBodySchema = z.object({
  challengeId: z
    .string({ required_error: 'Sesi pemeriksaan wajah wajib disertakan.' })
    .trim()
    .uuid('Sesi pemeriksaan wajah tidak valid.'),
  type: z.enum(['CHECK_IN', 'CHECK_OUT']).optional(),
  latitude: optionalFiniteCoord.refine(
    (val) => val === undefined || (val >= -90 && val <= 90),
    'Latitude harus berada di antara -90 hingga 90.',
  ),
  longitude: optionalFiniteCoord.refine(
    (val) => val === undefined || (val >= -180 && val <= 180),
    'Longitude harus berada di antara -180 hingga 180.',
  ),
});

const monthFilterSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}$/, 'Format filter bulan harus YYYY-MM.')
  .refine((val) => {
    const [, monthStr] = val.split('-');
    const monthNum = Number(monthStr);
    return Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12;
  }, 'Bulan pada filter harus berada di antara 01 hingga 12.');

export const attendanceHistoryQuerySchema = z.object({
  month: monthFilterSchema.optional(),
});

export const participantReportExportQuerySchema = z.object({
  format: z.enum(['xlsx', 'pdf']),
  month: monthFilterSchema.optional(),
});
