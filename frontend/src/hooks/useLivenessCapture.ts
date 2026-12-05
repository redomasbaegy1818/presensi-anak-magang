import { useCallback, useEffect, useRef, useState } from 'react';
import {
  probeLivenessPose,
  requestLivenessChallenge,
} from '../services/faceService.ts';
import type { LivenessPurpose, LivenessStep } from '../types/domain.ts';

export type LivenessDirection = 'CENTER' | 'LEFT' | 'RIGHT' | 'ANY';

export interface LivenessGuide {
  stepNumber: number;
  totalSteps: number;
  completedSteps: number;
  direction: LivenessDirection;
  instruction: string;
  hint: string;
  progress: number;
  confirmed?: boolean;
}

const PROBE_INTERVAL_MS = 80;
const STEP_TIMEOUT_MS = 20_000;
const STEP_CONFIRM_PAUSE_MS = 150;
const FINAL_CONFIRM_PAUSE_MS = 200;
const MAX_CENTER_YAW = 0.25;
const MIN_TURN_DELTA = 0.07;

function buildTurnMeta(step: LivenessStep): {
  direction: LivenessDirection;
  shortLabel: string;
  instruction: string;
  defaultHint: string;
  oppositeHint: string;
} {
  if (step === 'TURN_RIGHT') {
    return {
      direction: 'RIGHT',
      shortLabel: 'Kanan',
      instruction: 'Toleh ke KANAN →',
      defaultHint: 'Tolehkan kepala sedikit ke kanan hingga bingkai hijau...',
      oppositeHint: 'Arah terbalik — tolehkan kepala ke KANAN (arah panah →).',
    };
  }
  if (step === 'TURN_LEFT') {
    return {
      direction: 'LEFT',
      shortLabel: 'Kiri',
      instruction: 'Toleh ke KIRI ←',
      defaultHint: 'Tolehkan kepala sedikit ke kiri hingga bingkai hijau...',
      oppositeHint: 'Arah terbalik — tolehkan kepala ke KIRI (arah panah ←).',
    };
  }
  return {
    direction: 'ANY',
    shortLabel: 'Kiri / Kanan',
    instruction: 'Gerakkan kepala ke kiri atau kanan',
    defaultHint: 'Gerakkan kepala sedikit hingga bingkai hijau...',
    oppositeHint: 'Gerakkan kepala sedikit lagi hingga bingkai hijau...',
  };
}

/**
 * Real-time guided 3-step liveness capture:
 * 1) Hadap Depan -> 2) Toleh Kanan -> 3) Toleh Kiri.
 * Advances automatically when each pose is detected, with clear green feedback.
 */
export function useLivenessCapture(
  captureFrameBlob: () => Promise<Blob>,
  captureProbeBlob?: () => Promise<Blob>,
) {
  const probeCapture = captureProbeBlob ?? captureFrameBlob;
  const [livenessGuide, setLivenessGuide] = useState<LivenessGuide | null>(null);
  const timersRef = useRef<Set<number>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const timers = timersRef.current;
    return () => {
      mountedRef.current = false;
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  const waitMs = useCallback((ms: number) => {
    return new Promise<void>((resolve, reject) => {
      const id = window.setTimeout(() => {
        timersRef.current.delete(id);
        if (!mountedRef.current) {
          reject(new Error('Pemindaian dibatalkan.'));
          return;
        }
        resolve();
      }, ms);
      timersRef.current.add(id);
    });
  }, []);

  const captureLivenessSequence = useCallback(
    async (
      purpose: LivenessPurpose,
    ): Promise<{ challengeId: string; frames: Blob[] }> => {
      try {
        const challenge = await requestLivenessChallenge(purpose);
        const turnSteps =
          challenge.steps.length >= 2
            ? challenge.steps
            : (['TURN_RIGHT', 'TURN_LEFT'] as LivenessStep[]);
        const totalSteps = 1 + turnSteps.length;

        // Langkah 1: Hadap Depan
        setLivenessGuide({
          stepNumber: 1,
          totalSteps,
          completedSteps: 0,
          direction: 'CENTER',
          instruction: 'Hadap DEPAN (Lurus)',
          hint: 'Posisikan wajah lurus di dalam lingkaran...',
          progress: 10,
        });

        let centerFrame: Blob | null = null;
        let centerYaw = 0;
        const centerDeadline = Date.now() + STEP_TIMEOUT_MS;

        while (Date.now() < centerDeadline) {
          if (!mountedRef.current) {
            throw new Error('Pemindaian dibatalkan.');
          }
          const blob = await probeCapture();
          const probe = await probeLivenessPose(blob, 'center');

          if (
            probe.status === 'face_detected' &&
            typeof probe.yawScore === 'number' &&
            Math.abs(probe.yawScore) <= MAX_CENTER_YAW
          ) {
            centerFrame = await captureFrameBlob();
            centerYaw = probe.yawScore;
            setLivenessGuide({
              stepNumber: 1,
              totalSteps,
              completedSteps: 1,
              direction: 'CENTER',
              instruction: 'Depan Selesai ✓',
              hint: 'Bagus! Sekarang bersiap toleh ke kanan...',
              progress: 33,
              confirmed: true,
            });
            await waitMs(STEP_CONFIRM_PAUSE_MS);
            break;
          }

          setLivenessGuide({
            stepNumber: 1,
            totalSteps,
            completedSteps: 0,
            direction: 'CENTER',
            instruction: 'Hadap DEPAN (Lurus)',
            hint:
              probe.status === 'face_detected'
                ? 'Luruskan wajah menghadap tepat ke kamera.'
                : probe.message,
            progress: probe.status === 'face_detected' ? 22 : 10,
          });
          await waitMs(PROBE_INTERVAL_MS);
        }

        if (!centerFrame) {
          throw new Error(
            'Waktu tunggu habis sebelum wajah menghadap depan. Posisikan wajah lurus di tengah lalu coba lagi.',
          );
        }

        const frames: Blob[] = [centerFrame];

        // Langkah 2 & 3: Kanan lalu Kiri
        for (let idx = 0; idx < turnSteps.length; idx += 1) {
          const step = turnSteps[idx]!;
          const stepNumber = idx + 2;
          const baseProgress = Math.round(((stepNumber - 1) / totalSteps) * 100);
          const doneProgress = Math.round((stepNumber / totalSteps) * 100);
          const meta = buildTurnMeta(step);

          setLivenessGuide({
            stepNumber,
            totalSteps,
            completedSteps: stepNumber - 1,
            direction: meta.direction,
            instruction: meta.instruction,
            hint: meta.defaultHint,
            progress: baseProgress,
          });

          let capturedTurn: Blob | null = null;
          const turnDeadline = Date.now() + STEP_TIMEOUT_MS;

          while (Date.now() < turnDeadline) {
            if (!mountedRef.current) {
              throw new Error('Pemindaian dibatalkan.');
            }
            const blob = await probeCapture();
            const probe = await probeLivenessPose(blob, 'turn');

            if (
              probe.status === 'face_detected' &&
              typeof probe.yawScore === 'number'
            ) {
              const movement =
                step === 'TURN_ANY'
                  ? Math.abs(probe.yawScore - centerYaw)
                  : (probe.yawScore - centerYaw) *
                    (step === 'TURN_LEFT' ? 1 : -1);

              const ratio = Math.min(
                1,
                Math.max(0, movement) / MIN_TURN_DELTA,
              );
              const liveProgress =
                baseProgress +
                Math.round(ratio * (doneProgress - baseProgress - 4));

              if (movement >= MIN_TURN_DELTA) {
                capturedTurn = blob;
                const isLast = stepNumber === totalSteps;
                setLivenessGuide({
                  stepNumber,
                  totalSteps,
                  completedSteps: stepNumber,
                  direction: meta.direction,
                  instruction: isLast
                    ? 'Berhasil! Wajah Terverifikasi ✓'
                    : `${meta.shortLabel} Selesai ✓`,
                  hint: isLast
                    ? 'Semua tahap selesai, sedang memproses...'
                    : 'Bagus! Lanjut ke arah berikutnya...',
                  progress: doneProgress,
                  confirmed: true,
                });
                await waitMs(
                  isLast ? FINAL_CONFIRM_PAUSE_MS : STEP_CONFIRM_PAUSE_MS,
                );
                break;
              }

              setLivenessGuide({
                stepNumber,
                totalSteps,
                completedSteps: stepNumber - 1,
                direction: meta.direction,
                instruction: meta.instruction,
                hint: movement < -0.02 ? meta.oppositeHint : meta.defaultHint,
                progress: liveProgress,
              });
            } else {
              setLivenessGuide({
                stepNumber,
                totalSteps,
                completedSteps: stepNumber - 1,
                direction: meta.direction,
                instruction: meta.instruction,
                hint:
                  probe.status === 'no_face'
                    ? 'Wajah keluar lingkaran — cukup tolehkan sedikit saja.'
                    : probe.status === 'multiple_faces'
                      ? 'Pastikan hanya 1 wajah yang terlihat di kamera.'
                      : meta.defaultHint,
                progress: baseProgress,
              });
            }

            await waitMs(PROBE_INTERVAL_MS);
          }

          if (!capturedTurn) {
            throw new Error(
              `Gerakan ke ${meta.shortLabel.toLowerCase()} belum terbaca. Tolehkan kepala sedikit sesuai arah panah lalu coba lagi.`,
            );
          }

          frames.push(capturedTurn);
        }

        return { challengeId: challenge.challengeId, frames };
      } finally {
        if (mountedRef.current) {
          setLivenessGuide(null);
        }
      }
    },
    [captureFrameBlob, probeCapture, waitMs],
  );

  return { livenessGuide, captureLivenessSequence };
}
