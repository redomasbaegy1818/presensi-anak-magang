import {
  createFaceAuditLog,
  getProtectedFaceTemplateForVerification,
  listOtherProtectedFaceTemplates,
  upsertProtectedFaceTemplate,
} from '../repositories/faceTemplateRepository.js';
import { findParticipantById } from '../repositories/participantRepository.js';
import { getOrCreateAttendanceSetting } from '../repositories/settingsRepository.js';
import { AppError } from '../utils/appError.js';
import {
  computeCosineSimilarity,
  decryptEmbedding,
  encryptEmbedding,
} from '../utils/crypto.js';
import {
  extractFaceEmbeddingViaService,
  type FaceDetectionStatus,
  type NormalizedFaceBox,
} from './faceServiceClient.js';
import {
  consumeLivenessChallenge,
  evaluateLivenessFrames,
  runWithChallengeIdempotency,
  type LivenessFrame,
} from './livenessService.js';
import { invalidateSessionCacheByUserId } from './sessionService.js';

export type FaceVerificationState =
  | 'verified'
  | 'not_verified'
  | 'unknown_participant'
  | 'no_face'
  | 'multiple_faces'
  | 'insufficient_quality'
  | 'liveness_failed';

export interface FaceRegistrationOutcome {
  registered: boolean;
  status:
    | 'registered'
    | 'no_face'
    | 'multiple_faces'
    | 'insufficient_quality'
    | 'liveness_failed';
  reason: string;
  bbox: NormalizedFaceBox | null;
  registeredAt: string | null;
  updatedAt: string | null;
  message: string;
}

export interface FaceVerificationOutcome {
  status: FaceVerificationState;
  reason: string;
  matched: boolean;
  bbox: NormalizedFaceBox | null;
  message: string;
}

export interface InternalFaceVerificationOutcome extends FaceVerificationOutcome {
  similarityScore: number | null;
  threshold: number | null;
}

function mapDetectionStatusToIssue(
  status: FaceDetectionStatus,
): 'no_face' | 'multiple_faces' | 'insufficient_quality' {
  if (status === 'no_face') return 'no_face';
  if (status === 'multiple_faces') return 'multiple_faces';
  return 'insufficient_quality';
}

const FACE_UPDATE_REQUIRES_ADMIN_MESSAGE =
  'Wajah yang dipindai tidak cocok dengan data wajah terdaftar. Demi keamanan, data wajah hanya dapat diperbarui oleh pemilik wajah yang sama. Jika wajah Anda berubah signifikan, minta admin untuk mereset data wajah Anda.';

/**
 * Registers (first time) or refreshes a participant's face template.
 *
 * Security rules:
 * - Every capture must pass the active liveness challenge (anti-spoofing).
 * - If a template already exists, the new face must match it. A different
 *   face can only be enrolled after an admin explicitly resets the template.
 * - A face already enrolled on another account is rejected.
 */
export async function registerParticipantFace(
  participantId: string,
  frames: LivenessFrame[],
  challengeId: string,
  actorUserId?: string,
): Promise<FaceRegistrationOutcome> {
  return runWithChallengeIdempotency(
    challengeId,
    participantId,
    'FACE_REGISTRATION',
    async () => {
      const participant = await findParticipantById(participantId);
  if (!participant || participant.status !== 'ACTIVE') {
    throw AppError.forbidden(
      'Status kepesertaan Anda tidak aktif untuk pendaftaran wajah.',
    );
  }

  const steps = consumeLivenessChallenge(
    challengeId,
    participant.id,
    'FACE_REGISTRATION',
  );
  const liveness = await evaluateLivenessFrames(steps, frames);

  if (!liveness.passed) {
    return {
      registered: false,
      status: liveness.status,
      reason: liveness.reason,
      bbox: liveness.bbox,
      registeredAt: null,
      updatedAt: null,
      message: liveness.message,
    };
  }

  const extracted = liveness.center;
  const embedding = liveness.embedding;
  const setting = await getOrCreateAttendanceSetting();

  const isUpdate = Boolean(participant.faceTemplate);
  if (isUpdate) {
    const existingTemplate = await getProtectedFaceTemplateForVerification(
      participant.id,
    );
    const compatible =
      existingTemplate &&
      existingTemplate.modelName === extracted.modelName &&
      existingTemplate.embeddingDim === embedding.length;

    // Templates from an older recognition model cannot be compared; allow
    // re-enrolment in that case (still protected by liveness + duplicate check).
    if (existingTemplate && compatible) {
      let storedEmbedding: number[];
      try {
        storedEmbedding = decryptEmbedding(
          existingTemplate.encryptedEmbedding,
          existingTemplate.encryptionIv,
          existingTemplate.encryptionAuthTag,
        );
      } catch {
        throw new AppError(
          403,
          'FACE_UPDATE_REQUIRES_ADMIN',
          FACE_UPDATE_REQUIRES_ADMIN_MESSAGE,
        );
      }

      const similarity = computeCosineSimilarity(embedding, storedEmbedding);
      if (similarity < setting.faceMatchThreshold) {
        throw new AppError(
          403,
          'FACE_UPDATE_REQUIRES_ADMIN',
          FACE_UPDATE_REQUIRES_ADMIN_MESSAGE,
        );
      }
    }
  }

  const otherTemplates = await listOtherProtectedFaceTemplates(participant.id);
  for (const other of otherTemplates) {
    if (
      other.modelName !== extracted.modelName ||
      other.embeddingDim !== embedding.length
    ) {
      continue;
    }

    let otherEmbedding: number[];
    try {
      otherEmbedding = decryptEmbedding(
        other.encryptedEmbedding,
        other.encryptionIv,
        other.encryptionAuthTag,
      );
    } catch {
      continue;
    }

    const similarity = computeCosineSimilarity(embedding, otherEmbedding);
    if (similarity >= setting.faceMatchThreshold) {
      throw AppError.conflict(
        'Wajah ini sudah terdaftar pada akun peserta lain. Satu wajah hanya dapat digunakan untuk satu akun.',
        'DUPLICATE_FACE_TEMPLATE',
      );
    }
  }

  const encrypted = encryptEmbedding(embedding);
  const saved = await upsertProtectedFaceTemplate({
    participantId: participant.id,
    encryptedEmbedding: encrypted.encryptedEmbedding,
    encryptionIv: encrypted.encryptionIv,
    encryptionAuthTag: encrypted.encryptionAuthTag,
    detectorName: extracted.detectorName,
    modelName: extracted.modelName,
    embeddingDim: extracted.embeddingDim ?? embedding.length,
    qualityScore: extracted.confidence,
  });

  await createFaceAuditLog({
    participantId: participant.id,
    actorUserId: actorUserId ?? participant.userId,
    action: isUpdate ? 'SELF_UPDATE' : 'INITIAL_ENROLL',
    reason: isUpdate
      ? 'Pembaruan foto wajah oleh peserta (terverifikasi).'
      : 'Pendaftaran wajah pertama kali.',
    modelName: extracted.modelName,
    qualityScore: extracted.confidence,
  });

      invalidateSessionCacheByUserId(participant.userId);

      return {
        registered: true,
        status: 'registered',
        reason: 'ok',
        bbox: extracted.bbox,
        registeredAt: saved.registeredAt.toISOString(),
        updatedAt: saved.updatedAt.toISOString(),
        message: isUpdate
          ? 'Data wajah berhasil diperbarui.'
          : 'Wajah berhasil didaftarkan.',
      };
    },
  );
}

/**
 * Compares an already-extracted embedding with the participant's stored template.
 */
export async function matchEmbeddingWithParticipantTemplate(
  participantId: string,
  extracted: {
    modelName: string;
    embedding: number[];
    bbox: NormalizedFaceBox | null;
  },
): Promise<InternalFaceVerificationOutcome> {
  const template = await getProtectedFaceTemplateForVerification(participantId);
  if (!template) {
    return {
      status: 'unknown_participant',
      reason: 'face_not_registered',
      matched: false,
      bbox: extracted.bbox,
      message: 'Data wajah peserta belum terdaftar di sistem.',
      similarityScore: null,
      threshold: null,
    };
  }

  if (
    template.modelName !== extracted.modelName ||
    template.embeddingDim !== extracted.embedding.length
  ) {
    return {
      status: 'unknown_participant',
      reason: 'template_incompatible',
      matched: false,
      bbox: extracted.bbox,
      message: 'Data wajah perlu didaftarkan ulang agar sesuai dengan model aktif.',
      similarityScore: null,
      threshold: null,
    };
  }

  const storedEmbedding = decryptEmbedding(
    template.encryptedEmbedding,
    template.encryptionIv,
    template.encryptionAuthTag,
  );
  const setting = await getOrCreateAttendanceSetting();
  const threshold = setting.faceMatchThreshold;
  const similarity = computeCosineSimilarity(
    extracted.embedding,
    storedEmbedding,
  );
  const matched = similarity >= threshold;

  return {
    status: matched ? 'verified' : 'not_verified',
    reason: matched ? 'matched' : 'mismatch',
    matched,
    bbox: extracted.bbox,
    message: matched
      ? 'Identitas wajah berhasil diverifikasi.'
      : 'Wajah tidak sesuai dengan profil peserta yang terdaftar.',
    similarityScore: similarity,
    threshold,
  };
}

export async function verifyParticipantFaceInternal(
  participantId: string,
  imageBuffer: Buffer,
  mimeType: string,
  filename: string,
): Promise<InternalFaceVerificationOutcome> {
  const participant = await findParticipantById(participantId);
  if (!participant || participant.status !== 'ACTIVE') {
    return {
      status: 'unknown_participant',
      reason: 'participant_unavailable',
      matched: false,
      bbox: null,
      message: 'Peserta tidak ditemukan atau status kepesertaan nonaktif.',
      similarityScore: null,
      threshold: null,
    };
  }

  if (!participant.faceTemplate) {
    return {
      status: 'unknown_participant',
      reason: 'face_not_registered',
      matched: false,
      bbox: null,
      message: 'Data wajah peserta belum terdaftar di sistem.',
      similarityScore: null,
      threshold: null,
    };
  }

  const extracted = await extractFaceEmbeddingViaService(
    imageBuffer,
    mimeType,
    filename,
  );

  if (extracted.status !== 'face_detected' || !extracted.embedding) {
    return {
      status: mapDetectionStatusToIssue(extracted.status),
      reason: extracted.reason,
      matched: false,
      bbox: extracted.bbox,
      message: extracted.message,
      similarityScore: null,
      threshold: null,
    };
  }

  return matchEmbeddingWithParticipantTemplate(participant.id, {
    modelName: extracted.modelName,
    embedding: extracted.embedding,
    bbox: extracted.bbox,
  });
}

/**
 * Strips internal similarity score/threshold before sending verification state to frontend.
 */
export async function verifyParticipantFace(
  participantId: string,
  imageBuffer: Buffer,
  mimeType: string,
  filename: string,
): Promise<FaceVerificationOutcome> {
  const outcome = await verifyParticipantFaceInternal(
    participantId,
    imageBuffer,
    mimeType,
    filename,
  );

  return {
    status: outcome.status,
    reason: outcome.reason,
    matched: outcome.matched,
    bbox: outcome.bbox,
    message: outcome.message,
  };
}
