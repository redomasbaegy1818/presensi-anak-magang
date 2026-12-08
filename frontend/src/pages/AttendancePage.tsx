import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CameraCaptureFrame,
  WebcamPreview,
  type CameraUiState,
} from '../components/camera/index.ts';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  LiveWibClock,
  LoadingState,
} from '../components/ui/index.ts';
import { useAuth } from '../hooks/useAuth.ts';
import { useLivenessCapture } from '../hooks/useLivenessCapture.ts';
import { usePageTitle } from '../hooks/usePageTitle.ts';
import { useToast } from '../hooks/useToast.ts';
import { useWebcam } from '../hooks/useWebcam.ts';
import { ApiError } from '../services/apiClient.ts';
import {
  getTodayAttendance,
  markAttendanceFrame,
} from '../services/attendanceService.ts';
import type {
  AttendanceActionType,
  AttendanceMarkResponse,
  TodayAttendanceSummary,
} from '../types/domain.ts';
import {
  formatAttendanceStatus,
  formatTanggalId,
  formatWaktuWib,
} from '../utils/formatDate.ts';
import { calculateDistanceMeters, formatDistanceMeters } from '../utils/location.ts';

export default function AttendancePage() {
  usePageTitle('Presensi Harian');
  const navigate = useNavigate();
  const { clearAuthenticatedUser } = useAuth();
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

  const [today, setToday] = useState<TodayAttendanceSummary | null>(null);
  const [selectedType, setSelectedType] =
    useState<AttendanceActionType>('CHECK_IN');
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [flowState, setFlowState] = useState<
    | 'idle'
    | 'verifying'
    | 'failed'
    | 'no_face'
    | 'multiple_faces'
    | 'low_quality'
  >('idle');
  const [statusTitle, setStatusTitle] = useState<string | undefined>(undefined);
  const [statusMessage, setStatusMessage] = useState<string | undefined>(undefined);
  const [geoState, setGeoState] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    'idle',
  );
  const [coords, setCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracyMeters: number;
  } | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  const refreshLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGeoState('error');
      setGeoError('Browser Anda tidak mendukung akses lokasi GPS.');
      return;
    }

    setGeoState('loading');
    setGeoError(null);

    const onSuccess = (position: GeolocationPosition) => {
      setCoords({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracyMeters: Math.round(position.coords.accuracy),
      });
      setGeoState('ready');
      setGeoError(null);
    };

    const onFinalError = (err: GeolocationPositionError) => {
      setGeoState('error');
      if (err.code === err.PERMISSION_DENIED) {
        setGeoError(
          'Izin lokasi GPS ditolak browser. Aktifkan izin lokasi di pengaturan situs lalu tekan Perbarui.',
        );
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        setGeoError(
          'Sinyal lokasi perangkat tidak tersedia. Pastikan GPS HP aktif lalu coba lagi.',
        );
      } else {
        setGeoError(
          'Waktu pengambilan lokasi habis. Tekan Perbarui untuk mencoba kembali.',
        );
      }
    };

    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          onFinalError(err);
          return;
        }
        // Fallback cepat untuk kondisi sinyal GPS di dalam ruangan
        navigator.geolocation.getCurrentPosition(onSuccess, onFinalError, {
          enableHighAccuracy: false,
          timeout: 5000,
          maximumAge: 120_000,
        });
      },
      { enableHighAccuracy: true, timeout: 4500, maximumAge: 45_000 },
    );
  }, []);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      const data = await getTodayAttendance();
      setToday(data);
      if (data.nextAction === 'CHECK_OUT') {
        setSelectedType('CHECK_OUT');
      } else {
        setSelectedType('CHECK_IN');
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearAuthenticatedUser();
        navigate('/masuk', {
          replace: true,
          state: { authNotice: 'unauthorized' },
        });
        return;
      }
      setSummaryError(
        error instanceof ApiError
          ? error.message
          : 'Tidak dapat terhubung ke server untuk memuat status presensi hari ini.',
      );
    } finally {
      setLoadingSummary(false);
    }
  }, [clearAuthenticatedUser, navigate]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const requireLocation = Boolean(today?.rules.requireLocation);
  const canAttemptAttendance = Boolean(
    today &&
      today.participantActive &&
      today.withinInternshipPeriod &&
      today.faceRegistered &&
      today.todayPermission?.status !== 'APPROVED' &&
      today.nextAction !== 'COMPLETED',
  );
  const hasCheckedInPre = Boolean(today?.todayRecord?.checkInAt);
  const isCheckInPre = selectedType === 'CHECK_IN';
  const canShowCameraCapture = Boolean(
    canAttemptAttendance &&
      !(isCheckInPre && hasCheckedInPre) &&
      !(!isCheckInPre && !hasCheckedInPre),
  );

  useEffect(() => {
    if (requireLocation && canAttemptAttendance) {
      refreshLocation();
    }
  }, [requireLocation, canAttemptAttendance, refreshLocation]);

  useEffect(() => {
    if (canShowCameraCapture) {
      void tryAutoStartCamera();
    }
  }, [canShowCameraCapture, tryAutoStartCamera]);

  useEffect(() => {
    const perm = today?.todayPermission;
    if (!perm || perm.status !== 'REJECTED' || hasCheckedInPre) return;

    const seenKey = `mp_seen_rejected_perm_${perm.id}`;
    try {
      if (window.localStorage.getItem(seenKey) === '1') return;
      window.localStorage.setItem(seenKey, '1');
    } catch {
      // Abaikan kegagalan localStorage pada mode privat.
    }

    showToast({
      tone: 'danger',
      title: 'Izin Anda Ditolak',
      message: perm.adminNote
        ? `Izin Anda ditolak, mohon melakukan presensi seperti biasa. Catatan admin: ${perm.adminNote}`
        : 'Izin Anda ditolak, mohon melakukan presensi seperti biasa.',
      durationMs: 7500,
    });
  }, [today?.todayPermission, hasCheckedInPre, showToast]);

  if (loadingSummary) {
    return (
      <div className="bg-white border border-[var(--color-border)] rounded-[var(--radius-md)] p-6">
        <LoadingState label="Memuat status presensi hari ini..." />
      </div>
    );
  }

  if (summaryError || !today) {
    return (
      <ErrorState
        title="Gagal memuat status presensi"
        description={summaryError ?? 'Status presensi hari ini belum tersedia.'}
        action={
          <Button size="sm" variant="secondary" onClick={() => void loadSummary()}>
            Muat Ulang
          </Button>
        }
      />
    );
  }

  if (!today.participantActive) {
    return (
      <Alert tone="danger" title="Kepesertaan Nonaktif">
        Status kepesertaan Anda saat ini nonaktif sehingga presensi tidak dapat
        dilakukan. Hubungi admin kantor untuk informasi lebih lanjut.
      </Alert>
    );
  }

  if (!today.withinInternshipPeriod) {
    return (
      <Alert tone="warning" title="Di Luar Masa Magang">
        Tanggal hari ini berada di luar periode magang Anda. Hubungi admin kantor
        jika terdapat ketidaksesuaian tanggal.
      </Alert>
    );
  }

  if (!today.faceRegistered) {
    return (
      <section className="bg-white border border-[var(--color-border)] rounded-[var(--radius-md)] p-5">
        <EmptyState
          title="Pendaftaran wajah diperlukan"
          description="Presensi belum diaktifkan karena data wajah Anda belum didaftarkan."
          action={
            <Button
              size="lg"
              onClick={() => navigate('/peserta/daftar-wajah')}
            >
              Lanjutkan ke Pendaftaran Wajah
            </Button>
          }
        />
      </section>
    );
  }

  if (today.todayPermission?.status === 'APPROVED') {
    const perm = today.todayPermission;
    return (
      <div className="space-y-4 animate-panel-enter">
        <Alert tone="info" title="Izin Disetujui Untuk Hari Ini">
          Pengajuan {perm.type === 'SAKIT' ? 'sakit' : 'izin'} Anda pada{' '}
          {formatTanggalId(today.attendanceDate)} telah disetujui, sehingga Anda
          tidak perlu melakukan presensi wajah hari ini.
        </Alert>

        <section className="bg-white border border-[var(--color-border)] rounded-[var(--radius-md)] shadow-[var(--shadow-sm)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--color-bg-subtle)]">
            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
              Rincian Izin Aktif
            </h2>
            <Badge tone="success">Disetujui</Badge>
          </div>
          <p className="text-sm text-[var(--color-text-secondary)]">
            <strong>Keterangan:</strong> {perm.reason}
          </p>
          {perm.adminNote && (
            <p className="text-sm text-[var(--color-text-secondary)]">
              <strong>Catatan Admin:</strong> {perm.adminNote}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/peserta/izin')}
            >
              Lihat Pengajuan Izin
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/peserta/riwayat')}
            >
              Riwayat Presensi
            </Button>
          </div>
        </section>
      </div>
    );
  }

  if (today.nextAction === 'COMPLETED' && today.todayRecord) {
    const rec = today.todayRecord;
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Presensi Hari Ini Selesai">
          Presensi masuk dan pulang Anda pada{' '}
          {formatTanggalId(rec.attendanceDate)} sudah tercatat lengkap.
        </Alert>

        <section className="bg-white border border-[var(--color-border)] rounded-[var(--radius-md)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--color-bg-subtle)]">
            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
              Ringkasan Kehadiran Hari Ini
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={rec.status === 'PRESENT' ? 'success' : 'warning'}>
                {formatAttendanceStatus(rec.status)}
              </Badge>
              {rec.isOutsideLocation && (
                <Badge tone="warning">Di Luar Jangkauan</Badge>
              )}
            </div>
          </div>

          {rec.isOutsideLocation && (
            <p className="text-xs text-[var(--color-warning-text)] bg-amber-50 border border-amber-200 rounded-[var(--radius-sm)] px-3 py-2">
              Catatan: Sebagian atau seluruh presensi hari ini tercatat di luar jangkauan radius kantor.
            </p>
          )}

          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-[var(--color-text-muted)]">Jam Masuk</dt>
              <dd className="font-semibold tabular-nums mt-0.5">
                {formatWaktuWib(rec.checkInAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-text-muted)]">Jam Pulang</dt>
              <dd className="font-semibold tabular-nums mt-0.5">
                {formatWaktuWib(rec.checkOutAt)}
              </dd>
            </div>
          </dl>

          <div className="pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/peserta/riwayat')}
            >
              Lihat Riwayat Presensi
            </Button>
          </div>
        </section>
      </div>
    );
  }

  const hasCheckedIn = Boolean(today.todayRecord?.checkInAt);
  const hasCheckedOut = Boolean(today.todayRecord?.checkOutAt);
  const isCheckInSelected = selectedType === 'CHECK_IN';
  const actionLabel = isCheckInSelected ? 'Presensi Masuk' : 'Presensi Pulang';
  const checkInBlockedByExisting = isCheckInSelected && hasCheckedIn;
  const checkOutBlockedByMissingCheckIn = !isCheckInSelected && !hasCheckedIn;

  const uiState: CameraUiState = (() => {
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
    void startCamera();
  };

  const handleNonRecordedResponse = (result: AttendanceMarkResponse) => {
    setStatusMessage(result.message);
    switch (result.verificationStatus) {
      case 'no_face':
        setFlowState('no_face');
        setStatusTitle(undefined);
        break;
      case 'multiple_faces':
        setFlowState('multiple_faces');
        setStatusTitle(undefined);
        break;
      case 'insufficient_quality':
        setFlowState('low_quality');
        setStatusTitle(undefined);
        break;
      case 'liveness_failed':
        setFlowState('failed');
        setStatusTitle('Pemeriksaan keaslian wajah gagal');
        break;
      case 'not_verified':
        setFlowState('failed');
        setStatusTitle('Verifikasi wajah gagal');
        break;
      case 'unknown_participant':
        setFlowState('failed');
        setStatusTitle('Data wajah tidak ditemukan');
        break;
      default:
        setFlowState('failed');
        setStatusTitle('Presensi belum dapat dicatat');
    }
  };

  const distanceMeters =
    coords &&
    today.rules.officeLatitude !== null &&
    today.rules.officeLongitude !== null
      ? Math.round(
          calculateDistanceMeters(
            coords.latitude,
            coords.longitude,
            today.rules.officeLatitude,
            today.rules.officeLongitude,
          ),
        )
      : null;
  const isOutsideOffice = Boolean(
    today.rules.requireLocation &&
      distanceMeters !== null &&
      distanceMeters > today.rules.officeRadiusMeters,
  );

  const handleCaptureAndMark = async () => {
    if (today.nextAction === 'COMPLETED') return;

    if (today.rules.requireLocation && !coords) {
      setFlowState('failed');
      setStatusTitle('Lokasi GPS Diperlukan');
      setStatusMessage(
        'Aktifkan izin lokasi GPS pada browser dan tekan "Perbarui Lokasi" sebelum mengambil foto presensi.',
      );
      refreshLocation();
      return;
    }

    setFlowState('verifying');
    setStatusTitle('Ikuti instruksi di layar kamera...');
    setStatusMessage(
      'Hadap lurus, lalu tolehkan kepala sedikit sesuai arah yang muncul.',
    );

    try {
      const { challengeId, frames } =
        await captureLivenessSequence('ATTENDANCE');
      setStatusTitle('Memverifikasi dan mencatat presensi...');
      setStatusMessage(
        'Tahan posisi sejenak, sistem sedang memproses presensi Anda.',
      );
      const coordPayload = coords
        ? { latitude: coords.latitude, longitude: coords.longitude }
        : undefined;
      let result: AttendanceMarkResponse;
      try {
        result = await markAttendanceFrame(
          frames,
          challengeId,
          selectedType,
          coordPayload,
        );
      } catch (firstErr) {
        const isTransient =
          firstErr instanceof ApiError &&
          (firstErr.status === 0 ||
            firstErr.status === 408 ||
            firstErr.status >= 502);
        if (!isTransient) throw firstErr;

        try {
          result = await markAttendanceFrame(
            frames,
            challengeId,
            selectedType,
            coordPayload,
          );
        } catch (retryErr) {
          const stillTransient =
            retryErr instanceof ApiError &&
            (retryErr.status === 0 ||
              retryErr.status === 408 ||
              retryErr.status >= 502);
          if (!stillTransient) throw retryErr;

          const latest = await getTodayAttendance().catch(() => null);
          const rec = latest?.todayRecord;
          const recordedNow =
            rec &&
            (selectedType === 'CHECK_IN'
              ? Boolean(rec.checkInAt)
              : Boolean(rec.checkOutAt));
          if (recordedNow && rec) {
            const msg =
              selectedType === 'CHECK_IN'
                ? rec.status === 'LATE'
                  ? 'Presensi masuk berhasil dicatat dengan status Terlambat.'
                  : 'Presensi masuk Anda berhasil dicatat tepat waktu.'
                : 'Presensi pulang Anda berhasil dicatat.';
            result = {
              recorded: true,
              verificationStatus: 'verified',
              message: msg,
              attendance: {
                id: rec.id,
                participantName: rec.participantName,
                attendanceType: selectedType,
                attendanceDate: rec.attendanceDate,
                recordedAt:
                  (selectedType === 'CHECK_IN'
                    ? rec.checkInAt
                    : rec.checkOutAt) ?? new Date().toISOString(),
                checkInAt: rec.checkInAt,
                checkOutAt: rec.checkOutAt,
                distanceMeters:
                  selectedType === 'CHECK_IN'
                    ? rec.checkInDistanceMeters
                    : rec.checkOutDistanceMeters,
                isOutsideLocation:
                  selectedType === 'CHECK_IN'
                    ? rec.checkInOutsideLocation
                    : rec.checkOutOutsideLocation,
                status: rec.status,
                confirmationMessage: msg,
              },
            };
          } else {
            throw retryErr;
          }
        }
      }

      if (result.recorded && result.attendance) {
        stopCamera();
        const attendance = result.attendance;
        const typeLabel =
          attendance.attendanceType === 'CHECK_IN'
            ? 'Presensi Masuk'
            : 'Presensi Pulang';

        if (attendance.isOutsideLocation) {
          showToast({
            tone: 'danger',
            title: `${typeLabel} Berhasil (Di Luar Lokasi)`,
            message:
              attendance.status === 'LATE'
                ? 'Presensi tercatat terlambat dan berada di luar jangkauan lokasi kantor.'
                : 'Presensi berhasil dicatat, namun posisi Anda berada di luar jangkauan lokasi kantor.',
          });
        } else if (attendance.status === 'LATE') {
          showToast({
            tone: 'warning',
            title: `${typeLabel} Berhasil (Terlambat)`,
            message: attendance.confirmationMessage,
          });
        } else {
          showToast({
            tone: 'success',
            title: `${typeLabel} Berhasil`,
            message: attendance.confirmationMessage,
          });
        }

        navigate('/peserta/hasil-presensi', {
          replace: true,
          state: { attendance: result.attendance },
        });
        return;
      }

      handleNonRecordedResponse(result);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearAuthenticatedUser();
        navigate('/masuk', {
          replace: true,
          state: { authNotice: 'unauthorized' },
        });
        return;
      }

      setFlowState('failed');
      setStatusTitle('Presensi belum dapat dicatat');
      if (error instanceof ApiError) {
        setStatusMessage(error.message);
        if (error.code === 'DUPLICATE_ATTENDANCE' || error.code === 'DUPLICATE_CHECK_IN') {
          void loadSummary();
        }
      } else {
        setStatusMessage(
          'Koneksi ke server terganggu. Periksa jaringan Anda lalu coba lagi.',
        );
      }
    }
  };

  const handleRetry = () => {
    setFlowState('idle');
    setStatusTitle(undefined);
    setStatusMessage(undefined);
  };

  return (
    <div className="space-y-4 animate-panel-enter">
      {today.checkoutReminder?.dueToday && (
        <Alert
          tone="warning"
          title="Pengingat Presensi Pulang"
          action={
            selectedType !== 'CHECK_OUT' ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSelectedType('CHECK_OUT')}
              >
                Presensi Pulang Sekarang
              </Button>
            ) : undefined
          }
        >
          Jam kerja hari ini telah berakhir. Segera lakukan{' '}
          <strong>Presensi Pulang</strong> sebelum pukul{' '}
          {today.checkoutReminder.checkOutEndTime} WIB agar tidak tercatat lupa
          check-out.
        </Alert>
      )}

      {(today.checkoutReminder?.missedDates.length ?? 0) > 0 && (
        <Alert tone="warning" title="Catatan Lupa Presensi Pulang Sebelumnya">
          Anda tercatat belum melakukan presensi pulang pada tanggal:{' '}
          <strong>
            {today.checkoutReminder!.missedDates
              .map((d) => formatTanggalId(d))
              .join(', ')}
          </strong>
          . Hubungi admin apabila memerlukan koreksi jam pulang.
        </Alert>
      )}

      {today.todayPermission?.status === 'REJECTED' && !hasCheckedIn && (
        <Alert
          tone="danger"
          title="Pengajuan Izin Ditolak"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/peserta/izin')}
            >
              Lihat Detail Izin
            </Button>
          }
        >
          Izin Anda ditolak, mohon melakukan presensi seperti biasa.
          {today.todayPermission.adminNote && (
            <span className="block mt-1 text-xs">
              Catatan admin: {today.todayPermission.adminNote}
            </span>
          )}
        </Alert>
      )}

      {today.todayPermission?.status === 'PENDING' && (
        <Alert
          tone="info"
          title="Pengajuan Izin Sedang Menunggu Persetujuan"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/peserta/izin')}
            >
              Pantau Izin
            </Button>
          }
        >
          Anda memiliki pengajuan{' '}
          {today.todayPermission.type === 'SAKIT' ? 'sakit' : 'izin'} untuk
          hari ini. Apabila Anda tetap hadir ke kantor, Anda masih dapat
          melakukan presensi di bawah.
        </Alert>
      )}

      <section className="bg-white border border-[var(--color-border)] rounded-[var(--radius-md)] shadow-[var(--shadow-sm)] p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <LiveWibClock />
              <span className="text-xs text-[var(--color-text-muted)]">
                {formatTanggalId(today.attendanceDate)}
              </span>
            </div>
            <Link
              to="/peserta/riwayat"
              className="text-xs font-medium text-[var(--color-accent-text)] hover:underline sm:hidden shrink-0"
            >
              Riwayat
            </Link>
          </div>
          <p className="text-xs text-[var(--color-text-secondary)]">
            <span className="font-semibold text-[var(--color-text-primary)]">
              {actionLabel}
            </span>{' '}
            · Masuk {today.rules.workStartTime} WIB (toleransi{' '}
            {today.rules.lateToleranceMinutes}m) · Pulang{' '}
            {today.rules.workEndTime} WIB
          </p>
          {today.todayRecord?.checkInAt && (
            <p className="text-xs text-[var(--color-success)] font-medium tabular-nums">
              Jam masuk tercatat: {formatWaktuWib(today.todayRecord.checkInAt)}
            </p>
          )}
        </div>

        <Link
          to="/peserta/riwayat"
          className="hidden sm:inline text-xs font-medium text-[var(--color-accent-text)] hover:underline shrink-0"
        >
          Lihat Riwayat
        </Link>
      </section>

      <section
        aria-label="Pilih Jenis Presensi"
        className="bg-white border border-[var(--color-border)] rounded-[var(--radius-md)] shadow-[var(--shadow-sm)] p-3 sm:p-4 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs sm:text-sm font-semibold text-[var(--color-text-primary)]">
            Jenis Presensi
          </h2>
          <span className="text-[11px] sm:text-xs text-[var(--color-text-muted)]">
            {hasCheckedIn ? 'Check-in selesai' : 'Langkah 1: Masuk'}
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="Opsi presensi masuk dan pulang"
          className="grid grid-cols-2 gap-2 sm:gap-2.5"
        >
          <button
            type="button"
            role="radio"
            aria-checked={isCheckInSelected}
            onClick={() => {
              if (hasCheckedIn) stopCamera();
              setSelectedType('CHECK_IN');
              handleRetry();
            }}
            className={[
              'text-left rounded-[var(--radius-md)] border p-2.5 sm:p-3 transition-colors cursor-pointer min-h-[48px]',
              isCheckInSelected
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-subtle)]/70'
                : 'border-[var(--color-border)] bg-white hover:bg-slate-50',
            ].join(' ')}
          >
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs sm:text-sm font-semibold text-[var(--color-text-primary)]">
                Masuk
              </span>
              {hasCheckedIn ? (
                <Badge tone="success">Tercatat</Badge>
              ) : (
                <Badge tone={isCheckInSelected ? 'accent' : 'neutral'}>
                  {isCheckInSelected ? 'Dipilih' : 'Masuk'}
                </Badge>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-[var(--color-text-secondary)] mt-1 tabular-nums">
              {hasCheckedIn
                ? `${formatWaktuWib(today.todayRecord?.checkInAt)}`
                : `${today.rules.checkInStartTime} – ${today.rules.workStartTime} WIB`}
            </p>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={!isCheckInSelected}
            onClick={() => {
              if (!hasCheckedIn) stopCamera();
              setSelectedType('CHECK_OUT');
              handleRetry();
            }}
            className={[
              'text-left rounded-[var(--radius-md)] border p-2.5 sm:p-3 transition-colors cursor-pointer min-h-[48px]',
              !isCheckInSelected
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-subtle)]/70'
                : 'border-[var(--color-border)] bg-white hover:bg-slate-50',
            ].join(' ')}
          >
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs sm:text-sm font-semibold text-[var(--color-text-primary)]">
                Pulang
              </span>
              {hasCheckedOut ? (
                <Badge tone="success">Tercatat</Badge>
              ) : (
                <Badge tone={!isCheckInSelected ? 'accent' : 'neutral'}>
                  {!isCheckInSelected ? 'Dipilih' : 'Pulang'}
                </Badge>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-[var(--color-text-secondary)] mt-1 tabular-nums">
              {hasCheckedIn
                ? `${today.rules.workEndTime} – ${today.rules.checkOutEndTime} WIB`
                : 'Setelah check-in'}
            </p>
          </button>
        </div>
      </section>

      {today.rules.requireLocation && (
        <section className="bg-white border border-[var(--color-border)] rounded-[var(--radius-md)] shadow-[var(--shadow-sm)] p-3 sm:p-4 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                Lokasi GPS Kantor
              </span>
              {geoState === 'loading' && (
                <Badge tone="neutral">Memeriksa lokasi...</Badge>
              )}
              {geoState === 'ready' && !isOutsideOffice && (
                <Badge tone="success">Dalam Radius Kantor</Badge>
              )}
              {geoState === 'ready' && isOutsideOffice && (
                <Badge tone="warning">Di Luar Radius Kantor</Badge>
              )}
              {geoState === 'error' && (
                <Badge tone="warning">Lokasi Belum Aktif</Badge>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={geoState === 'loading'}
              onClick={refreshLocation}
            >
              {geoState === 'loading' ? 'Memperbarui...' : 'Perbarui Lokasi'}
            </Button>
          </div>

          {geoState === 'ready' && distanceMeters !== null ? (
            <p
              className={[
                'text-xs',
                isOutsideOffice
                  ? 'text-[var(--color-warning-text)] font-medium'
                  : 'text-[var(--color-text-secondary)]',
              ].join(' ')}
            >
              Jarak terdeteksi: <strong>{formatDistanceMeters(distanceMeters)}</strong>{' '}
              dari titik kantor (batas area{' '}
              <strong>{today.rules.officeRadiusMeters} m</strong>
              {coords ? `, akurasi GPS ~${coords.accuracyMeters} m` : ''}).
              {isOutsideOffice
                ? ' Anda tetap dapat melakukan presensi, namun akan tercatat di luar lokasi pada laporan admin.'
                : ''}
            </p>
          ) : geoError ? (
            <p className="text-xs text-[var(--color-danger-text)]">{geoError}</p>
          ) : (
            <p className="text-xs text-[var(--color-text-secondary)]">
              Sistem mencatat lokasi GPS Anda saat presensi (radius area kantor{' '}
              {today.rules.officeRadiusMeters} meter). Presensi di luar area tetap diproses namun ditandai di laporan admin.
            </p>
          )}
        </section>
      )}

      {checkInBlockedByExisting ? (
        <Alert
          tone="success"
          title="Presensi Masuk Hari Ini Sudah Tercatat"
          action={
            <Button
              size="sm"
              variant="primary"
              onClick={() => setSelectedType('CHECK_OUT')}
            >
              Pindah ke Presensi Pulang
            </Button>
          }
        >
          Anda sudah mencatat presensi masuk pada pukul{' '}
          {formatWaktuWib(today.todayRecord?.checkInAt)}. Gunakan opsi{' '}
          <strong>Presensi Pulang</strong> saat jam kerja selesai.
        </Alert>
      ) : checkOutBlockedByMissingCheckIn ? (
        <Alert
          tone="warning"
          title="Belum Ada Presensi Masuk"
          action={
            <Button
              size="sm"
              variant="primary"
              onClick={() => setSelectedType('CHECK_IN')}
            >
              Pilih Presensi Masuk
            </Button>
          }
        >
          Anda belum melakukan presensi masuk hari ini. Catat{' '}
          <strong>Presensi Masuk</strong> terlebih dahulu sebelum presensi pulang.
        </Alert>
      ) : (
        <CameraCaptureFrame
          state={uiState}
          statusTitle={statusTitle}
          statusMessage={
            webcamStatus === 'unavailable'
              ? (cameraError ?? undefined)
              : statusMessage
          }
          captureLabel={
            isCheckInSelected ? 'Catat Presensi Masuk' : 'Catat Presensi Pulang'
          }
          onRequestPermission={handleRequestPermission}
          onCapture={() => {
            void handleCaptureAndMark();
          }}
          onRetry={handleRetry}
          livenessGuide={livenessGuide}
          previewSlot={
            <WebcamPreview
              videoRef={videoRef}
              webcamStatus={webcamStatus}
              detectedBox={null}
            />
          }
        />
      )}

      <details className="rounded-[var(--radius-md)] bg-white border border-[var(--color-border)] px-4 py-2.5 text-xs text-[var(--color-text-secondary)]">
        <summary className="font-medium text-[var(--color-text-primary)] cursor-pointer select-none">
          Butuh bantuan presensi atau kamera bermasalah?
        </summary>
        <ul className="mt-2 list-disc pl-4 space-y-1 leading-relaxed">
          <li>
            Pastikan Anda menekan tombol saat jam layanan aktif (sesuai jadwal di atas).
          </li>
          <li>
            Jika verifikasi gagal berulang kali, perbaiki pencahayaan atau perbarui foto
            wajah di menu <strong>Profil → Perbarui Data Wajah</strong>.
          </li>
          <li>
            Jika kamera diblokir, klik ikon kamera/gembok di browser lalu pilih Izinkan.
          </li>
        </ul>
      </details>
    </div>
  );
}
