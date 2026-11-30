import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button, Input } from '../components/ui/index.ts';
import type { AttendanceSettingsData } from '../types/domain.ts';

export interface AttendanceSettingsFormProps {
  initialValues: AttendanceSettingsData;
  submitting?: boolean;
  serverErrors?: Record<string, string[]>;
  onSubmit: (values: AttendanceSettingsData) => void | Promise<void>;
}

const HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function toMinutes(hhMm: string): number {
  const [hStr, mStr] = hhMm.split(':');
  return Number(hStr) * 60 + Number(mStr);
}

function formatMinutesToHhMm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function validateSettingsClient(
  values: AttendanceSettingsData,
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!HH_MM_REGEX.test(values.checkInStartTime)) {
    errors.checkInStartTime = 'Format jam buka presensi tidak valid.';
  }
  if (!HH_MM_REGEX.test(values.workStartTime)) {
    errors.workStartTime = 'Format jam masuk kantor tidak valid.';
  }
  if (!HH_MM_REGEX.test(values.workEndTime)) {
    errors.workEndTime = 'Format jam pulang kantor tidak valid.';
  }
  if (!HH_MM_REGEX.test(values.checkOutEndTime)) {
    errors.checkOutEndTime = 'Format batas akhir check-out tidak valid.';
  }

  if (
    !Number.isInteger(values.lateToleranceMinutes) ||
    values.lateToleranceMinutes < 0 ||
    values.lateToleranceMinutes > 180
  ) {
    errors.lateToleranceMinutes =
      'Toleransi keterlambatan harus antara 0 hingga 180 menit.';
  }

  if (Object.keys(errors).length > 0) {
    return errors;
  }

  const checkInStart = toMinutes(values.checkInStartTime);
  const workStart = toMinutes(values.workStartTime);
  const workEnd = toMinutes(values.workEndTime);
  const checkOutEnd = toMinutes(values.checkOutEndTime);

  if (checkInStart > workStart) {
    errors.checkInStartTime =
      'Jam buka presensi tidak boleh lebih lambat dari jam masuk kantor.';
  }
  if (workStart >= workEnd) {
    errors.workEndTime =
      'Jam pulang kantor harus lebih lambat dari jam masuk kantor.';
  } else if (workStart + values.lateToleranceMinutes >= workEnd) {
    errors.lateToleranceMinutes =
      'Jam masuk ditambah toleransi harus lebih awal dari jam pulang kantor.';
  }
  if (checkOutEnd < workEnd) {
    errors.checkOutEndTime =
      'Batas akhir check-out tidak boleh lebih awal dari jam pulang kantor.';
  }

  if (
    !Number.isInteger(values.officeRadiusMeters) ||
    values.officeRadiusMeters < 25 ||
    values.officeRadiusMeters > 5000
  ) {
    errors.officeRadiusMeters =
      'Radius kantor harus berupa bilangan bulat antara 25 hingga 5000 meter.';
  }

  const hasLat =
    values.officeLatitude !== null && Number.isFinite(values.officeLatitude);
  const hasLon =
    values.officeLongitude !== null && Number.isFinite(values.officeLongitude);

  if (hasLat !== hasLon) {
    errors[hasLat ? 'officeLongitude' : 'officeLatitude'] =
      'Koordinat latitude dan longitude kantor harus diisi berpasangan.';
  }
  if (
    hasLat &&
    (values.officeLatitude! < -90 || values.officeLatitude! > 90)
  ) {
    errors.officeLatitude = 'Latitude kantor harus berada di antara -90 hingga 90.';
  }
  if (
    hasLon &&
    (values.officeLongitude! < -180 || values.officeLongitude! > 180)
  ) {
    errors.officeLongitude =
      'Longitude kantor harus berada di antara -180 hingga 180.';
  }
  if (values.requireLocation && (!hasLat || !hasLon)) {
    errors.officeLatitude =
      'Koordinat lokasi kantor wajib diisi saat validasi GPS diaktifkan.';
  }

  return errors;
}

export function AttendanceSettingsForm({
  initialValues,
  submitting = false,
  serverErrors,
  onSubmit,
}: AttendanceSettingsFormProps) {
  const [values, setValues] = useState<AttendanceSettingsData>(initialValues);
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [locatingOffice, setLocatingOffice] = useState(false);
  const [geoNotice, setGeoNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setValues(initialValues);
    setClientErrors({});
    setGeoNotice(null);
  }, [initialValues]);

  const handleUseCurrentLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoNotice({
        tone: 'error',
        text: 'Browser Anda tidak mendukung fitur geolokasi GPS.',
      });
      return;
    }

    setLocatingOffice(true);
    setGeoNotice(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lon = Number(position.coords.longitude.toFixed(6));
        setValues((prev) => ({
          ...prev,
          officeLatitude: lat,
          officeLongitude: lon,
        }));
        setClientErrors((prev) => ({
          ...prev,
          officeLatitude: '',
          officeLongitude: '',
        }));
        setGeoNotice({
          tone: 'success',
          text: `Koordinat perangkat berhasil diambil (${lat}, ${lon}, akurasi ~${Math.round(position.coords.accuracy)} m). Jangan lupa klik Simpan Pengaturan.`,
        });
        setLocatingOffice(false);
      },
      (err) => {
        const message =
          err.code === err.PERMISSION_DENIED
            ? 'Izin lokasi ditolak browser. Aktifkan izin lokasi pada ikon gembok di bilah alamat browser.'
            : 'Gagal membaca koordinat lokasi saat ini. Anda tetap dapat mengisi latitude dan longitude secara manual.';
        setGeoNotice({ tone: 'error', text: message });
        setLocatingOffice(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const effectiveLateDeadline = useMemo(() => {
    if (!HH_MM_REGEX.test(values.workStartTime)) return '—';
    const tolerance = Number.isFinite(values.lateToleranceMinutes)
      ? values.lateToleranceMinutes
      : 0;
    return formatMinutesToHhMm(toMinutes(values.workStartTime) + tolerance);
  }, [values.lateToleranceMinutes, values.workStartTime]);

  const getFieldError = (field: keyof AttendanceSettingsData): string | undefined => {
    return clientErrors[field] ?? serverErrors?.[field]?.[0];
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateSettingsClient(values);
    setClientErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }
    void onSubmit(values);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Buka Presensi Masuk (WIB)"
          type="time"
          required
          value={values.checkInStartTime}
          error={getFieldError('checkInStartTime')}
          onChange={(e) => {
            setClientErrors((prev) => ({ ...prev, checkInStartTime: '' }));
            setValues((prev) => ({ ...prev, checkInStartTime: e.target.value }));
          }}
          hint="Waktu paling awal peserta dapat melakukan check-in."
        />

        <Input
          label="Jam Masuk Kantor (WIB)"
          type="time"
          required
          value={values.workStartTime}
          error={getFieldError('workStartTime')}
          onChange={(e) => {
            setClientErrors((prev) => ({ ...prev, workStartTime: '' }));
            setValues((prev) => ({ ...prev, workStartTime: e.target.value }));
          }}
          hint="Patokan awal jam kerja peserta magang."
        />

        <Input
          label="Toleransi Keterlambatan (Menit)"
          type="number"
          min={0}
          max={180}
          step={1}
          required
          value={String(values.lateToleranceMinutes)}
          error={getFieldError('lateToleranceMinutes')}
          onChange={(e) => {
            const parsed =
              e.target.value === '' ? 0 : Math.trunc(Number(e.target.value));
            setClientErrors((prev) => ({ ...prev, lateToleranceMinutes: '' }));
            setValues((prev) => ({
              ...prev,
              lateToleranceMinutes: Number.isNaN(parsed) ? 0 : parsed,
            }));
          }}
          hint={`Check-in hingga ${effectiveLateDeadline} WIB tercatat Hadir; setelahnya Terlambat.`}
        />

        <Input
          label="Jam Pulang Kantor (WIB)"
          type="time"
          required
          value={values.workEndTime}
          error={getFieldError('workEndTime')}
          onChange={(e) => {
            setClientErrors((prev) => ({ ...prev, workEndTime: '' }));
            setValues((prev) => ({ ...prev, workEndTime: e.target.value }));
          }}
          hint="Batas akhir presensi masuk dan acuan waktu pulang."
        />

        <Input
          label="Batas Akhir Check-out (WIB)"
          type="time"
          required
          value={values.checkOutEndTime}
          error={getFieldError('checkOutEndTime')}
          onChange={(e) => {
            setClientErrors((prev) => ({ ...prev, checkOutEndTime: '' }));
            setValues((prev) => ({ ...prev, checkOutEndTime: e.target.value }));
          }}
          hint="Batas paling lambat peserta dapat mencatat check-out."
        />
      </div>

      <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg-subtle)]/50 p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Validasi Lokasi Kantor (GPS Geofencing)
            </h3>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
              Pantau dan tandai presensi yang dilakukan di luar radius area kantor pada laporan admin (peserta tetap dapat menyelesaikan presensi).
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={locatingOffice}
            onClick={handleUseCurrentLocation}
          >
            {locatingOffice ? 'Mengambil Lokasi...' : 'Gunakan Lokasi Saya Saat Ini'}
          </Button>
        </div>

        <label className="flex items-start gap-2.5 text-sm text-[var(--color-text-primary)] cursor-pointer">
          <input
            type="checkbox"
            checked={values.requireLocation}
            onChange={(e) => {
              const checked = e.target.checked;
              setClientErrors((prev) => ({
                ...prev,
                officeLatitude: '',
                officeLongitude: '',
              }));
              setValues((prev) => ({ ...prev, requireLocation: checked }));
            }}
            className="mt-1 size-4 accent-[var(--color-accent)]"
          />
          <span>
            Aktifkan pencatatan &amp; deteksi lokasi GPS peserta saat presensi masuk dan pulang.
          </span>
        </label>

        {geoNotice && (
          <p
            className={[
              'text-xs rounded-[var(--radius-sm)] px-3 py-2 border',
              geoNotice.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800',
            ].join(' ')}
          >
            {geoNotice.text}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input
            label="Latitude Kantor"
            type="number"
            step="any"
            placeholder="-6.208800"
            value={values.officeLatitude === null ? '' : String(values.officeLatitude)}
            error={getFieldError('officeLatitude')}
            onChange={(e) => {
              const raw = e.target.value;
              setClientErrors((prev) => ({ ...prev, officeLatitude: '' }));
              setValues((prev) => ({
                ...prev,
                officeLatitude: raw === '' ? null : Number(raw),
              }));
            }}
            hint="Rentang valid: -90 sampai 90."
          />

          <Input
            label="Longitude Kantor"
            type="number"
            step="any"
            placeholder="106.845600"
            value={values.officeLongitude === null ? '' : String(values.officeLongitude)}
            error={getFieldError('officeLongitude')}
            onChange={(e) => {
              const raw = e.target.value;
              setClientErrors((prev) => ({ ...prev, officeLongitude: '' }));
              setValues((prev) => ({
                ...prev,
                officeLongitude: raw === '' ? null : Number(raw),
              }));
            }}
            hint="Rentang valid: -180 sampai 180."
          />

          <Input
            label="Radius Area Kantor (Meter)"
            type="number"
            min={25}
            max={5000}
            step={5}
            required
            value={String(values.officeRadiusMeters)}
            error={getFieldError('officeRadiusMeters')}
            onChange={(e) => {
              const parsed =
                e.target.value === '' ? 150 : Math.trunc(Number(e.target.value));
              setClientErrors((prev) => ({ ...prev, officeRadiusMeters: '' }));
              setValues((prev) => ({
                ...prev,
                officeRadiusMeters: Number.isNaN(parsed) ? 150 : parsed,
              }));
            }}
            hint="Disarankan 100 – 200 m untuk akurasi GPS browser."
          />
        </div>

        {values.officeLatitude !== null &&
          values.officeLongitude !== null &&
          Number.isFinite(values.officeLatitude) &&
          Number.isFinite(values.officeLongitude) && (
            <p className="text-xs text-[var(--color-text-secondary)]">
              Titik kantor terpasang:{' '}
              <span className="font-mono text-[var(--color-text-primary)]">
                {values.officeLatitude}, {values.officeLongitude}
              </span>{' '}
              ·{' '}
              <a
                href={`https://www.google.com/maps?q=${values.officeLatitude},${values.officeLongitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--color-accent-text)] hover:underline font-medium"
              >
                Periksa di Google Maps
              </a>
            </p>
          )}
      </section>

      <label className="flex items-start gap-2.5 text-sm text-[var(--color-text-primary)] cursor-pointer">
        <input
          type="checkbox"
          checked={values.saveEvidence}
          onChange={(e) =>
            setValues((prev) => ({ ...prev, saveEvidence: e.target.checked }))
          }
          className="mt-1 size-4 accent-[var(--color-accent)]"
        />
        <span>
          Simpan foto bukti presensi secara privat untuk keperluan audit admin.
        </span>
      </label>

      <div className="rounded-[var(--radius-sm)] bg-[var(--color-bg-subtle)] border border-[var(--color-border)] px-3.5 py-2.5 text-xs text-[var(--color-text-secondary)]">
        Ringkasan aturan aktif: Check-in dibuka{' '}
        <strong className="text-[var(--color-text-primary)]">
          {values.checkInStartTime || '—'} WIB
        </strong>{' '}
        · Batas tepat waktu{' '}
        <strong className="text-[var(--color-text-primary)]">
          {effectiveLateDeadline} WIB
        </strong>{' '}
        · Jam pulang{' '}
        <strong className="text-[var(--color-text-primary)]">
          {values.workEndTime || '—'} WIB
        </strong>{' '}
        · Batas check-out{' '}
        <strong className="text-[var(--color-text-primary)]">
          {values.checkOutEndTime || '—'} WIB
        </strong>{' '}
        · Deteksi lokasi GPS{' '}
        <strong className="text-[var(--color-text-primary)]">
          {values.requireLocation
            ? `Aktif (radius ${values.officeRadiusMeters} m)`
            : 'Nonaktif'}
        </strong>
        .
      </div>

      <div className="pt-2 border-t border-[var(--color-bg-subtle)] flex justify-end">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Menyimpan...' : 'Simpan Pengaturan'}
        </Button>
      </div>
    </form>
  );
}
