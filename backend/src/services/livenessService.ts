import { randomUUID } from 'node:crypto';
import { AppError } from '../utils/appError.js';
import { computeCosineSimilarity } from '../utils/crypto.js';
import {
  analyzeLivenessBatchViaService,
  type InternalFaceExtractResult,
  type NormalizedFaceBox,
} from './faceServiceClient.js';

/**
 * Active liveness (anti-spoofing) check based on a server-issued, one-time
 * random head-turn challenge.
 *
 * Flow:
 * 1. Client requests a challenge -> server returns a random order of
 *    TURN_LEFT / TURN_RIGHT and keeps it in memory for a short time.
 * 2. Client captures 3 frames: frontal, step 1, step 2.
 * 3. Server consumes the challenge (single use) and checks that:
 *    - the frontal frame passes the strict quality gate and faces forward,
 *    - each turn frame shows exactly one face turned in the REQUESTED
 *      direction with enough 3D parallax (nose moves relative to the
 *      eye/mouth plane - a flat photo or screen cannot produce this),
 *    - every frame belongs to the same person.
 */

export type LivenessPurpose = 'ATTENDANCE' | 'FACE_REGISTRATION';
export type LivenessStep = 'TURN_LEFT' | 'TURN_RIGHT' | 'TURN_ANY';

export const LIVENESS_FRAME_COUNT = 3;

const CHALLENGE_TTL_MS = 180_000;
const MIN_CHALLENGE_AGE_MS = 800;
const MAX_ACTIVE_CHALLENGES = 5_000;

/** Frontal frame must be roughly straight (|yaw| below this). */
const MAX_CENTER_YAW = 0.25;
/** Turned frame must move at least this much away from the frontal frame. */
const MIN_TURN_DELTA = 0.07;
/** Minimum cosine similarity between frontal and turned frames (same person). */
const MIN_FRAME_IDENTITY_SIMILARITY = 0.28;

interface StoredChallenge {
  participantId: string;
  purpose: LivenessPurpose;
  steps: LivenessStep[];
  issuedAt: number;
  expiresAt: number;
}

const activeChallenges = new Map<string, StoredChallenge>();

function pruneExpiredChallenges(now: number): void {
  for (const [id, challenge] of activeChallenges) {
    if (challenge.expiresAt <= now) {
      activeChallenges.delete(id);
    }
  }
}

export interface IssuedLivenessChallenge {
  challengeId: string;
  steps: LivenessStep[];
  expiresAt: string;
  expiresInSeconds: number;
}

export function issueLivenessChallenge(
  participantId: string,
  purpose: LivenessPurpose,
  now: number = Date.now(),
): IssuedLivenessChallenge {
  pruneExpiredChallenges(now);

  for (const [id, challenge] of activeChallenges) {
    if (
      challenge.participantId === participantId &&
      challenge.purpose === purpose
    ) {
      activeChallenges.delete(id);
    }
  }

  if (activeChallenges.size >= MAX_ACTIVE_CHALLENGES) {
    throw AppError.tooManyRequests(
      'Layanan pemeriksaan wajah sedang sibuk. Silakan coba beberapa saat lagi.',
    );
  }

  const steps: LivenessStep[] = ['TURN_RIGHT', 'TURN_LEFT'];
  const challengeId = randomUUID();
  const expiresAt = now + CHALLENGE_TTL_MS;

  activeChallenges.set(challengeId, {
    participantId,
    purpose,
    steps,
    issuedAt: now,
    expiresAt,
  });

  return {
    challengeId,
    steps,
    expiresAt: new Date(expiresAt).toISOString(),
    expiresInSeconds: Math.round(CHALLENGE_TTL_MS / 1000),
  };
}

/**
 * Validates and burns a challenge. Each challenge can be used exactly once,
 * regardless of whether the following liveness evaluation succeeds.
 */
export function consumeLivenessChallenge(
  challengeId: string,
  participantId: string,
  purpose: LivenessPurpose,
  now: number = Date.now(),
): LivenessStep[] {
  const challenge = activeChallenges.get(challengeId);
  if (challenge) {
    activeChallenges.delete(challengeId);
  }

  if (
    !challenge ||
    challenge.participantId !== participantId ||
    challenge.purpose !== purpose ||
    challenge.expiresAt <= now
  ) {
    console.warn('[LIVENESS_CHALLENGE_INVALID]', {
      challengeId,
      hasChallenge: Boolean(challenge),
      participantMatch: challenge ? challenge.participantId === participantId : false,
      purposeMatch: challenge ? challenge.purpose === purpose : false,
      expiredMs: challenge ? now - challenge.expiresAt : null,
      activeCount: activeChallenges.size,
    });
    throw AppError.badRequest(
      'Sesi pemeriksaan keaslian wajah sudah kedaluwarsa atau tidak valid. Silakan ulangi pemindaian wajah.',
      'LIVENESS_CHALLENGE_INVALID',
    );
  }

  if (now - challenge.issuedAt < MIN_CHALLENGE_AGE_MS) {
    throw AppError.badRequest(
      'Pemindaian terlalu cepat. Ikuti instruksi gerakan kepala lalu ulangi.',
      'LIVENESS_TOO_FAST',
    );
  }

  return challenge.steps;
}

export interface LivenessFrame {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}

export type LivenessFailureStatus =
  | 'no_face'
  | 'multiple_faces'
  | 'insufficient_quality'
  | 'liveness_failed';

export type LivenessEvaluation =
  | {
      passed: true;
      center: InternalFaceExtractResult;
      embedding: number[];
      centerFrame: LivenessFrame;
    }
  | {
      passed: false;
      status: LivenessFailureStatus;
      reason: string;
      message: string;
      bbox: NormalizedFaceBox | null;
    };

function failLiveness(
  reason: string,
  message: string,
  bbox: NormalizedFaceBox | null = null,
): LivenessEvaluation {
  return { passed: false, status: 'liveness_failed', reason, message, bbox };
}

const STEP_LABEL: Record<LivenessStep, string> = {
  TURN_LEFT: 'kiri',
  TURN_RIGHT: 'kanan',
  TURN_ANY: 'kiri atau kanan',
};

export async function evaluateLivenessFrames(
  steps: LivenessStep[],
  frames: LivenessFrame[],
): Promise<LivenessEvaluation> {
  if (frames.length !== LIVENESS_FRAME_COUNT || steps.length !== 2) {
    throw AppError.badRequest(
      'Data pemindaian wajah tidak lengkap. Silakan ulangi pemindaian.',
      'LIVENESS_FRAMES_INCOMPLETE',
    );
  }

  const [centerFrame] = frames as [LivenessFrame, LivenessFrame, LivenessFrame];
  const { center, turns } = await analyzeLivenessBatchViaService(frames);

  if (center.status !== 'face_detected' || !center.embedding) {
    return {
      passed: false,
      status:
        center.status === 'no_face'
          ? 'no_face'
          : center.status === 'multiple_faces'
            ? 'multiple_faces'
            : 'insufficient_quality',
      reason: center.reason,
      message: center.message,
      bbox: center.bbox,
    };
  }

  const centerEmbedding = center.embedding;
  const centerYaw = center.yawScore ?? 0;
  if (Math.abs(centerYaw) > MAX_CENTER_YAW) {
    return failLiveness(
      'center_not_frontal',
      'Foto pertama harus diambil dengan wajah menghadap lurus ke kamera. Ulangi dan ikuti instruksi di layar.',
      center.bbox,
    );
  }

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i]!;
    const turn = turns[i]!;
    const label = STEP_LABEL[step];

    if (turn.status === 'multiple_faces') {
      return {
        passed: false,
        status: 'multiple_faces',
        reason: 'multiple_faces',
        message: 'Pastikan hanya satu wajah yang terlihat selama pemindaian.',
        bbox: null,
      };
    }

    if (turn.status !== 'face_detected' || turn.yawScore === null) {
      return failLiveness(
        'turn_face_lost',
        `Wajah tidak terlihat jelas saat menoleh ke ${label}. Tolehkan kepala perlahan dan tetap berada di dalam bingkai kamera.`,
        turn.bbox,
      );
    }

    if (step === 'TURN_ANY') {
      const absMovement = Math.abs(turn.yawScore - centerYaw);
      if (absMovement < MIN_TURN_DELTA) {
        return failLiveness(
          'turn_not_detected',
          'Gerakan kepala belum terbaca. Gerakkan atau putar kepala sedikit ke kiri atau kanan hingga indikator berwarna hijau.',
          turn.bbox,
        );
      }
    } else {
      const direction = step === 'TURN_LEFT' ? 1 : -1;
      const movement = (turn.yawScore - centerYaw) * direction;
      if (movement < MIN_TURN_DELTA) {
        return failLiveness(
          'turn_not_detected',
          `Gerakan menoleh ke ${label} belum terbaca. Tolehkan kepala sedikit ke ${label} sesuai instruksi, lalu ulangi.`,
          turn.bbox,
        );
      }
    }

    if (turn.embedding) {
      if (
        turn.modelName !== center.modelName ||
        turn.embedding.length !== centerEmbedding.length
      ) {
        return failLiveness(
          'model_mismatch',
          'Pemeriksaan keaslian wajah gagal diproses. Silakan ulangi pemindaian.',
          turn.bbox,
        );
      }

      const similarity = computeCosineSimilarity(centerEmbedding, turn.embedding);
      if (similarity < MIN_FRAME_IDENTITY_SIMILARITY) {
        return failLiveness(
          'identity_inconsistent',
          'Wajah pada setiap tahap pemindaian harus milik orang yang sama. Silakan ulangi pemindaian.',
          turn.bbox,
        );
      }
    }
  }

  return {
    passed: true,
    center,
    embedding: centerEmbedding,
    centerFrame,
  };
}

const CHALLENGE_RESULT_TTL_MS = 60_000;

interface CachedChallengeWork {
  expiresAt: number;
  promise: Promise<unknown>;
}

const challengeIdempotencyMap = new Map<string, CachedChallengeWork>();

function pruneChallengeIdempotency(now: number): void {
  for (const [key, entry] of challengeIdempotencyMap) {
    if (entry.expiresAt <= now) {
      challengeIdempotencyMap.delete(key);
    }
  }
}

/**
 * Deduplicates in-flight and recently-succeeded requests sharing the same
 * liveness challengeId so network/proxy retries do not trigger false 400 errors.
 */
export function runWithChallengeIdempotency<T>(
  challengeId: string,
  participantId: string,
  purpose: LivenessPurpose,
  work: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  pruneChallengeIdempotency(now);

  const key = `${purpose}:${participantId}:${challengeId}`;
  const existing = challengeIdempotencyMap.get(key);
  if (existing && existing.expiresAt > now) {
    return existing.promise as Promise<T>;
  }

  const promise = work().catch((error: unknown) => {
    challengeIdempotencyMap.delete(key);
    throw error;
  });

  challengeIdempotencyMap.set(key, {
    expiresAt: now + CHALLENGE_RESULT_TTL_MS,
    promise,
  });

  return promise;
}
