import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CameraCaptureFrame,
  WebcamPreview,
  type CameraUiState,
} from '../components/camera/index.ts';
import { Alert, Button, Modal } from '../components/ui/index.ts';
import { useAuth } from '../hooks/useAuth.ts';
import { useLivenessCapture } from '../hooks/useLivenessCapture.ts';
import { usePageTitle } from '../hooks/usePageTitle.ts';
import { useToast } from '../hooks/useToast.ts';
import { useWebcam } from '../hooks/useWebcam.ts';
import { ApiError } from '../services/apiClient.ts';
import {
  cancelParticipantRegistrationRequest,
  getAuthSession,
} from '../services/authService.ts';
import { registerParticipantFaceFrame } from '../services/faceService.ts';
import type {
  FaceBoundingBox,
  FaceRegistrationResult,
} from '../types/domain.ts';

export default function FaceRegistrationPage() {
  usePageTitle('Pendaftaran Wajah');
  const navigate = useNavigate();
  const { user, refreshSession, clearAuthenticatedUser } = useAuth();
  const { showToast } = useToast();
  const {
    videoRef,
    webcamStatus,
    cameraError,
    startCamera,
    tryAutoStartCamera,
    stopCamera,
    captureFrameBlob,
    captureProbeBlob,
  } = useWebcam();
  const { livenessGuide, captureLivenessSequence } = useLivenessCapture(
    captureFrameBlob,
    captureProbeBlob,
  );

  const [flowState, setFlowState] = useState<
    | 'idle'
    | 'detecting'
    | 'success'
    | 'no_face'
    | 'multiple_faces'
    | 'low_quality'
    | 'failed'
  >('idle');
  const [statusTitle, setStatusTitle] = useState<string | undefined>(undefined);
  const [statusMessage, setStatusMessage] = useState<string | undefined>(undefined);
  const [detectedBox, setDetectedBox] = useState<FaceBoundingBox | null>(null);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const alreadyRegistered = Boolean(user?.participant?.faceRegistered);

  useEffect(() => {
    if (!alreadyRegistered) {
      void tryAutoStartCamera();
    }
  }, [alreadyRegistered, tryAutoStartCamera]);

  const uiState: CameraUiState = (() => {
    if (flowState === 'success') return 'success';
    if (webcamStatus === 'permission') return 'permission';
    if (webcamStatus === 'loading') return 'loading';
    if (webcamStatus === 'unavailable') return 'unavailable';
    if (flowState === 'idle') return 'ready';
    return flowState;
  })();

  const handleRequestPermission = () => {
    setFlowState('idle');
    setStatusTitle(undefined);
    setStatusMessage(undefined);
    setDetectedBox(null);
    void startCamera();
  };

  const applyOutcome = async (result: FaceRegistrationResult) => {
    setDetectedBox(result.bbox);
    setStatusMessage(result.message);

    if (result.registered) {
      setFlowState('success');
      setStatusTitle('Pendaftaran wajah berhasil');
      stopCamera();
      showToast({
        tone: 'success',
        title: 'Pendaftaran Wajah Berhasil',
        message:
          result.message ||
          'Data wajah Anda berhasil disimpan dan siap digunakan untuk presensi.',
      });
      await refreshSession();
      return;
    }

    setStatusTitle(undefined);
    if (result.status === 'no_face') {
      setFlowState('no_face');
    } else if (result.status === 'multiple_faces') {
      setFlowState('multiple_faces');
    } else if (result.status === 'liveness_failed') {
      setFlowState('failed');
      setStatusTitle('Pemeriksaan keaslian wajah gagal');
    } else {
      setFlowState('low_quality');
    }
  };

  const handleCaptureAndRegister = async () => {
    setFlowState('detecting');
    setStatusTitle('Ikuti instruksi di layar kamera...');
    setStatusMessage(
      'Hadap lurus, lalu tolehkan kepala sedikit sesuai arah yang muncul.',
    );
    setDetectedBox(null);

    try {
      const { challengeId, frames } = await captureLivenessSequence(
        'FACE_REGISTRATION',
      );
      setStatusTitle('Memproses pendaftaran wajah...');
      setStatusMessage(
        'Tahan posisi sejenak, sistem sedang memeriksa keaslian dan menyimpan profil wajah.',
      );
      let result: FaceRegistrationResult;
      try {
        result = await registerParticipantFaceFrame(frames, challengeId);
      } catch (firstErr) {
        const isTransient =
          firstErr instanceof ApiError &&
          (firstErr.status === 0 ||
            firstErr.status === 408 ||
            firstErr.status >= 502);
        if (!isTransient) throw firstErr;
        try {
          result = await registerParticipantFaceFrame(frames, challengeId);
        } catch (retryErr) {
          const stillTransient =
            retryErr instanceof ApiError &&
            (retryErr.status === 0 ||
              retryErr.status === 408 ||
              retryErr.status >= 502);
          if (!stillTransient) throw retryErr;
          const session = await getAuthSession().catch(() => null);
          if (session?.authenticated && session.user?.participant?.faceRegistered) {
            result = {
              registered: true,
              status: 'registered',
              reason: 'ok',
              bbox: null,
              registeredAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              message: 'Wajah berhasil didaftarkan.',
            };
          } else {
            throw retryErr;
          }
        }
      }
      await applyOutcome(result);
    } catch (error) {
      setDetectedBox(null);
      setFlowState('failed');
      setStatusTitle('Pendaftaran wajah belum berhasil');
      if (error instanceof ApiError) {
        setStatusMessage(error.message);
        showToast({
          tone: 'danger',
          title: 'Pendaftaran Wajah Ditolak',
          message: error.message,
        });
      } else {
        setStatusMessage(
          'Pendaftaran wajah gagal diproses. Periksa koneksi Anda lalu coba lagi.',
        );
      }
    }
  };

  const handleRetry = () => {
    setFlowState('idle');
    setStatusTitle(undefined);
    setStatusMessage(undefined);
    setDetectedBox(null);
    if (webcamStatus !== 'ready') {
      void startCamera();
    }
  };

  const handleCancelRegistration = async () => {
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await cancelParticipantRegistrationRequest();
      stopCamera();
      setCancelConfirmOpen(false);
      clearAuthenticatedUser();
      showToast({
        tone: 'success',
        title: 'Pendaftaran Dibatalkan',
        message: res.message,
      });
      navigate('/masuk', {
        replace: true,
        state: { authNotice: 'registration_cancelled' },
      });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'Gagal membatalkan pendaftaran. Periksa koneksi Anda lalu coba lagi.';
      setCancelError(message);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-3">
      {alreadyRegistered && flowState !== 'success' ? (
        <Alert tone="info" title="Wajah Sudah Terdaftar">
          Data wajah Anda sudah aktif. Pembaruan wajah hanya diizinkan untuk
          pemilik wajah yang sama; jika perlu mendaftar ulang dengan perubahan
          wajah signifikan, minta admin untuk mereset data wajah Anda.
        </Alert>
      ) : (
        !alreadyRegistered &&
        flowState !== 'success' && (
          <Alert tone="warning" title="Selesaikan Pendaftaran Wajah">
            Menu Presensi, Pengajuan Izin, Riwayat, dan Profil terkunci sampai
            wajah Anda berhasil didaftarkan dan lolos verifikasi keunikan sistem.
          </Alert>
        )
      )}

      <CameraCaptureFrame
        state={uiState}
        statusTitle={statusTitle}
        statusMessage={
          webcamStatus === 'unavailable'
            ? (cameraError ?? undefined)
            : statusMessage
        }
        captureLabel={
          alreadyRegistered ? 'Perbarui Data Wajah' : 'Daftarkan Wajah Saya'
        }
        onRequestPermission={handleRequestPermission}
        onCapture={() => {
          void handleCaptureAndRegister();
        }}
        onRetry={handleRetry}
        livenessGuide={livenessGuide}
        previewSlot={
          <WebcamPreview
            videoRef={videoRef}
            webcamStatus={webcamStatus}
            detectedBox={detectedBox}
          />
        }
      />

      <details className="rounded-[var(--radius-md)] bg-white border border-[var(--color-border)] px-4 py-2.5 text-xs text-[var(--color-text-secondary)]">
        <summary className="font-medium text-[var(--color-text-primary)] cursor-pointer select-none">
          Tips agar pendaftaran wajah cepat berhasil
        </summary>
        <ul className="mt-2 list-disc pl-4 space-y-1 leading-relaxed">
          <li>Hadapkan wajah lurus ke kamera di dalam bingkai sudut.</li>
          <li>Pastikan cahaya dari depan cukup terang dan tidak buram.</li>
          <li>Lepas masker/penutup wajah dan pastikan hanya ada 1 orang di kamera.</li>
          <li>Jika kamera tidak muncul, cek izin kamera di bilah alamat browser.</li>
        </ul>
      </details>

      {alreadyRegistered || flowState === 'success' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm">
          <Link
            to="/peserta/profil"
            className="text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:underline"
          >
            Kembali ke Profil
          </Link>
          <Button
            size="sm"
            variant="primary"
            onClick={() => navigate('/peserta/presensi')}
          >
            Ke Halaman Presensi
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm">
          <span className="text-xs text-[var(--color-text-secondary)]">
            Salah mendaftar atau ingin memakai akun lain?
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setCancelError(null);
              setCancelConfirmOpen(true);
            }}
          >
            Batalkan Pendaftaran
          </Button>
        </div>
      )}

      <Modal
        open={cancelConfirmOpen}
        onClose={() => {
          if (!cancelling) setCancelConfirmOpen(false);
        }}
        title="Batalkan Pendaftaran Akun?"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={cancelling}
              onClick={() => setCancelConfirmOpen(false)}
            >
              Kembali
            </Button>
            <Button
              variant="danger"
              loading={cancelling}
              onClick={() => {
                void handleCancelRegistration();
              }}
            >
              Ya, Batalkan Pendaftaran
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-[var(--color-text-secondary)]">
          {cancelError && (
            <Alert tone="danger" title="Pembatalan Gagal">
              {cancelError}
            </Alert>
          )}
          <p>
            Akun dan data pendaftaran Anda yang belum menyelesaikan verifikasi
            wajah akan dihapus dari sistem sehingga Anda dapat mendaftar ulang.
          </p>
        </div>
      </Modal>
    </div>
  );
}
