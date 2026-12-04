import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AdminLayout,
  AdminNotificationBell,
  ParticipantLayout,
  type NavItem,
} from '../components/layout/index.ts';
import {
  IconBarChart,
  IconCamera,
  IconClipboardCheck,
  IconClock,
  IconDashboard,
  IconSettings,
  IconUser,
  IconUsers,
} from '../components/ui/index.ts';
import { useAuth } from '../hooks/useAuth.ts';

const PARTICIPANT_NAV_CONFIG = [
  {
    id: 'presensi',
    label: 'Presensi',
    href: '/peserta/presensi',
    icon: <IconCamera className="size-4" />,
  },
  {
    id: 'izin',
    label: 'Izin',
    href: '/peserta/izin',
    icon: <IconClipboardCheck className="size-4" />,
  },
  {
    id: 'riwayat',
    label: 'Riwayat',
    href: '/peserta/riwayat',
    icon: <IconClock className="size-4" />,
  },
  {
    id: 'profil',
    label: 'Profil',
    href: '/peserta/profil',
    icon: <IconUser className="size-4" />,
  },
];

const ADMIN_NAV_CONFIG = [
  {
    id: 'dashboard',
    label: 'Ringkasan',
    href: '/admin/dashboard',
    icon: <IconDashboard className="size-4" />,
  },
  {
    id: 'peserta',
    label: 'Peserta Magang',
    href: '/admin/peserta',
    icon: <IconUsers className="size-4" />,
  },
  {
    id: 'presensi',
    label: 'Data Presensi',
    href: '/admin/presensi',
    icon: <IconClipboardCheck className="size-4" />,
  },
  {
    id: 'izin',
    label: 'Pengajuan Izin',
    href: '/admin/izin',
    icon: <IconClock className="size-4" />,
  },
  {
    id: 'laporan',
    label: 'Laporan',
    href: '/admin/laporan',
    icon: <IconBarChart className="size-4" />,
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan',
    href: '/admin/pengaturan',
    icon: <IconSettings className="size-4" />,
  },
];

function getParticipantPageTitle(pathname: string): string {
  if (pathname.startsWith('/peserta/daftar-wajah')) return 'Pendaftaran Wajah';
  if (pathname.startsWith('/peserta/hasil-presensi')) return 'Hasil Presensi';
  if (pathname.startsWith('/peserta/izin')) return 'Pengajuan Izin';
  if (pathname.startsWith('/peserta/riwayat')) return 'Riwayat Presensi';
  if (pathname.startsWith('/peserta/profil')) return 'Profil Peserta';
  return 'Presensi Harian';
}

function getAdminPageTitle(pathname: string): string {
  if (pathname.startsWith('/admin/peserta/')) return 'Detail Peserta Magang';
  if (pathname.startsWith('/admin/peserta')) return 'Peserta Magang';
  if (pathname.startsWith('/admin/presensi')) return 'Data Presensi';
  if (pathname.startsWith('/admin/izin')) return 'Pengajuan Izin';
  if (pathname.startsWith('/admin/laporan')) return 'Laporan Kehadiran';
  if (pathname.startsWith('/admin/pengaturan')) return 'Pengaturan Presensi';
  return 'Ringkasan Hari Ini';
}

export function ParticipantShellRoute() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const facePending = Boolean(user?.participant && !user.participant.faceRegistered);

  const navItems: NavItem[] = PARTICIPANT_NAV_CONFIG.map((item) => ({
    ...item,
    disabled: facePending && item.id !== 'presensi',
    active:
      item.id === 'presensi'
        ? pathname === '/peserta/presensi' ||
          pathname.startsWith('/peserta/daftar-wajah') ||
          pathname.startsWith('/peserta/hasil-presensi')
        : pathname.startsWith(item.href),
  }));

  const handleParticipantLogout = async () => {
    await logout();
    navigate('/masuk', {
      replace: true,
      state: { authNotice: 'logged_out' },
    });
  };

  return (
    <ParticipantLayout
      pageTitle={getParticipantPageTitle(pathname)}
      participantName={user?.participant?.fullName || user?.email}
      navItems={navItems}
      onNavigate={(id) => {
        if (facePending) {
          if (id === 'presensi') navigate('/peserta/daftar-wajah');
          return;
        }
        const target = PARTICIPANT_NAV_CONFIG.find((item) => item.id === id);
        if (target) navigate(target.href);
      }}
      onLogout={() => {
        void handleParticipantLogout();
      }}
    >
      <Outlet />
    </ParticipantLayout>
  );
}

export function AdminShellRoute() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const navItems: NavItem[] = ADMIN_NAV_CONFIG.map((item) => ({
    ...item,
    active: pathname.startsWith(item.href),
  }));

  const handleAdminLogout = async () => {
    await logout();
    navigate('/admin/masuk', {
      replace: true,
      state: { authNotice: 'logged_out' },
    });
  };

  return (
    <AdminLayout
      pageTitle={getAdminPageTitle(pathname)}
      navItems={navItems}
      userName={user?.username || user?.email || 'Admin Kantor'}
      topbarRightSlot={<AdminNotificationBell />}
      onNavigate={(id) => {
        const target = ADMIN_NAV_CONFIG.find((item) => item.id === id);
        if (target) navigate(target.href);
      }}
      onLogout={() => {
        void handleAdminLogout();
      }}
    >
      <Outlet />
    </AdminLayout>
  );
}
