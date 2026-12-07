import { useEffect, useState } from 'react';
import { Alert, Button, Input, Modal } from '../components/ui/index.ts';
import type { ParticipantProfile } from '../types/domain.ts';

export interface DeleteParticipantModalProps {
  participant: ParticipantProfile | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (confirmNimNis: string) => void;
  onDeactivateInstead?: (participant: ParticipantProfile) => void;
}

export function DeleteParticipantModal({
  participant,
  submitting,
  error,
  onClose,
  onConfirm,
  onDeactivateInstead,
}: DeleteParticipantModalProps) {
  const [confirmText, setConfirmText] = useState('');

  useEffect(() => {
    setConfirmText('');
  }, [participant]);

  const expectedNim = participant?.nimNis.trim().toUpperCase() ?? '';
  const isConfirmed =
    Boolean(expectedNim) && confirmText.trim().toUpperCase() === expectedNim;

  return (
    <Modal
      open={Boolean(participant)}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Hapus Akun Peserta Permanen"
      footer={
        <>
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            Batal
          </Button>
          {participant?.status === 'ACTIVE' && onDeactivateInstead && (
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={() => onDeactivateInstead(participant)}
            >
              Nonaktifkan Saja
            </Button>
          )}
          <Button
            variant="danger"
            loading={submitting}
            disabled={!isConfirmed}
            onClick={() => onConfirm(confirmText.trim())}
          >
            Hapus Permanen
          </Button>
        </>
      }
    >
      {participant && (
        <div className="space-y-3 text-sm">
          {error && (
            <Alert tone="danger" title="Penghapusan Gagal">
              {error}
            </Alert>
          )}

          <Alert tone="warning" title="Tindakan Tidak Dapat Dibatalkan">
            Menghapus <strong>{participant.fullName}</strong> (
            {participant.nimNis}) akan menghapus permanen akun login, data wajah,
            pengajuan izin, serta <strong>seluruh riwayat presensi &amp; foto bukti</strong>.
            {participant.status === 'ACTIVE' &&
              ' Jika hanya ingin menutup akses tanpa menghapus laporan, gunakan "Nonaktifkan Saja".'}
          </Alert>

          <Input
            label={`Ketik "${participant.nimNis}" untuk konfirmasi`}
            placeholder={participant.nimNis}
            disabled={submitting}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            autoComplete="off"
          />
        </div>
      )}
    </Modal>
  );
}
