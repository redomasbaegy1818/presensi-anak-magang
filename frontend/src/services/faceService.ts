import type {
  FaceDetectionResult,
  FaceRegistrationResult,
  FaceVerificationResult,
  LivenessChallenge,
  LivenessPurpose,
} from '../types/domain.ts';
import { apiRequest } from './apiClient.ts';

function buildImageFormData(imageBlob: Blob): FormData {
  const formData = new FormData();
  formData.append('image', imageBlob, 'frame.jpg');
  return formData;
}

function buildLivenessFormData(frames: Blob[], challengeId: string): FormData {
  const formData = new FormData();
  formData.append('challengeId', challengeId);
  frames.forEach((frame, index) => {
    formData.append('images', frame, `frame-${index}.jpg`);
  });
  return formData;
}

export function requestLivenessChallenge(
  purpose: LivenessPurpose,
): Promise<LivenessChallenge> {
  return apiRequest<LivenessChallenge>(
    `/participant/face/liveness-challenge?purpose=${encodeURIComponent(purpose)}`,
    {
      cache: 'no-store',
    },
  );
}

export function probeLivenessPose(
  imageBlob: Blob,
  mode: 'center' | 'turn',
): Promise<FaceDetectionResult> {
  return apiRequest<FaceDetectionResult>(
    `/participant/face/liveness-probe?mode=${mode}`,
    {
      method: 'POST',
      body: buildImageFormData(imageBlob),
    },
  );
}

export function detectFaceFrame(imageBlob: Blob): Promise<FaceDetectionResult> {
  return apiRequest<FaceDetectionResult>('/face/detect', {
    method: 'POST',
    body: buildImageFormData(imageBlob),
  });
}

export function registerParticipantFaceFrame(
  frames: Blob[],
  challengeId: string,
): Promise<FaceRegistrationResult> {
  return apiRequest<FaceRegistrationResult>('/participant/face/register', {
    method: 'POST',
    body: buildLivenessFormData(frames, challengeId),
    timeoutMs: 35_000,
  });
}

export function verifyParticipantFaceFrame(
  imageBlob: Blob,
): Promise<FaceVerificationResult> {
  return apiRequest<FaceVerificationResult>('/participant/face/verify', {
    method: 'POST',
    body: buildImageFormData(imageBlob),
  });
}
