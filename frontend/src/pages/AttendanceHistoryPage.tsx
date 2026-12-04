import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  ErrorState,
  Input,
  paginateItems,
  Pagination,
  type TableColumn,
} from '../components/ui/index.ts';
import { useAuth } from '../hooks/useAuth.ts';
import { usePageTitle } from '../hooks/usePageTitle.ts';
import { useToast } from '../hooks/useToast.ts';
import { ApiError, saveBlobAsFile } from '../services/apiClient.ts';
import {
  downloadParticipantReportFile,
  getParticipantAttendanceHistory,
} from '../services/attendanceService.ts';
import type {
  AttendanceRecordItem,
  ReportExportFormat,
} from '../types/domain.ts';
import {
  formatAttendanceDisplay,
  formatTanggalId,
  formatWaktuWib,
} from '../utils/formatDate.ts';

const COLUMNS: TableColumn<AttendanceRecordItem>[] = [
  {
    key: 'date',
    header: 'Tanggal',
    isRowHeader: true,
    render: (row) => (
      <span className="tabular-nums">{formatTanggalId(row.attendanceDate)}</span>
    ),
  },
  {
    key: 'checkIn',
    header: 'Masuk',
    render: (row) => (
      <span className="tabular-nums">{formatWaktuWib(row.checkInAt)}</span>
    ),
  },
  {
    key: 'checkOut',
    header: 'Pulang',
    render: (row) => (
      <span className="tabular-nums">{formatWaktuWib(row.checkOutAt)}</span>
    ),
  },
  {
    key: 'location',
    header: 'Lokasi',
    render: (row) => {
      if (row.isOutsideLocation) {
        return <Badge tone="warning">Di Luar Jangkauan</Badge>;
      }

      const dist = row.checkInDistanceMeters ?? row.checkOutDistanceMeters;
      if (dist != null) {
        return <Badge tone="success">Dalam Area</Badge>;
      }

      return <span className="text-xs text-[var(--color-text-muted)]">—</span>;
    },
  },
  {
    key: 'status',
    header: 'Status',
    render: (row) => {
      const display = formatAttendanceDisplay(row);
      return (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Badge tone={display.tone}>{display.label}</Badge>
            {row.isCorrected && (
              <span className="text-xs text-[var(--color-text-muted)]">
                (Koreksi)
              </span>
            )}
          </div>
          {display.tone === 'info' && row.notes && (
            <p className="text-xs text-[var(--color-text-muted)] line-clamp-1">
              {row.notes}
            </p>
          )}
        </div>
      );
    },
  },
];

export default function AttendanceHistoryPage() {
  usePageTitle('Riwayat Presensi');
  const navigate = useNavigate();
  const { clearAuthenticatedUser } = useAuth();
  const { showToast } = useToast();

  const [monthFilter, setMonthFilter] = useState('');
  const [rows, setRows] = useState<AttendanceRecordItem[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] =
    useState<ReportExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const res = await getParticipantAttendanceHistory(monthFilter || undefined);
      setRows(res.records);
      setPage(1);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearAuthenticatedUser();
        navigate('/masuk', {
          replace: true,
          state: { authNotice: 'unauthorized' },
        });
        return;
      }
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Gagal memuat riwayat presensi dari server.',
      );
    } finally {
      setLoading(false);
    }
  }, [monthFilter, clearAuthenticatedUser, navigate]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const { pagedItems } = useMemo(
    () => paginateItems(rows, page, pageSize),
    [rows, page, pageSize],
  );

  const handleExport = async (format: ReportExportFormat) => {
    if (exportingFormat) return;
    setExportingFormat(format);
    setExportError(null);
    try {
      const { blob, filename } = await downloadParticipantReportFile(
        format,
        monthFilter || undefined,
      );
      saveBlobAsFile(blob, filename);
      showToast({
        tone: 'success',
        title: 'Riwayat Presensi Diunduh',
        message: `File ${filename} berhasil diunduh.`,
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearAuthenticatedUser();
        navigate('/masuk', {
          replace: true,
          state: { authNotice: 'unauthorized' },
        });
        return;
      }
      setExportError(
        error instanceof ApiError
          ? error.message
          : 'Gagal mengunduh laporan kehadiran. Silakan coba lagi.',
      );
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div className="space-y-4">
      <section className="bg-white border border-[var(--color-border)] rounded-[var(--radius-md)] p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 flex-1">
          <div className="max-w-xs w-full">
            <Input
              label="Filter Bulan"
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
            />
          </div>
          {monthFilter && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setMonthFilter('')}
            >
              Tampilkan Semua
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={loading || Boolean(exportingFormat)}
            onClick={() => void handleExport('pdf')}
          >
            {exportingFormat === 'pdf' ? 'Menyiapkan PDF...' : 'Unduh PDF'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={loading || Boolean(exportingFormat)}
            onClick={() => void handleExport('xlsx')}
          >
            {exportingFormat === 'xlsx' ? 'Menyiapkan Excel...' : 'Unduh Excel'}
          </Button>
        </div>
      </section>

      {exportError && (
        <Alert
          tone="danger"
          title="Gagal mengunduh laporan"
          action={
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setExportError(null)}
            >
              Tutup
            </Button>
          }
        >
          {exportError}
        </Alert>
      )}

      {errorMessage ? (
        <ErrorState
          title="Gagal memuat riwayat"
          description={errorMessage}
          action={
            <Button size="sm" variant="secondary" onClick={() => void loadHistory()}>
              Muat Ulang
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          <DataTable
            caption="Riwayat presensi peserta magang"
            columns={COLUMNS}
            rows={pagedItems}
            loading={loading}
            getRowKey={(row) => row.id}
            emptyTitle="Belum ada riwayat presensi"
            emptyDescription={
              monthFilter
                ? 'Tidak ada catatan presensi pada bulan yang dipilih.'
                : 'Catatan presensi masuk dan pulang Anda akan tampil di sini setelah presensi dilakukan.'
            }
          />

          <Pagination
            page={page}
            pageSize={pageSize}
            totalItems={rows.length}
            loading={loading}
            itemLabel="catatan presensi"
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </div>
      )}
    </div>
  );
}
