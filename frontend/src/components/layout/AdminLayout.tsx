import { useState, type ReactNode } from 'react';
import { HelpGuideModal } from '../ui/HelpGuideModal.tsx';
import { Sidebar, type NavItem } from './Sidebar.tsx';
import { Topbar } from './Topbar.tsx';

export interface AdminLayoutProps {
  pageTitle: string;
  navItems: NavItem[];
  onNavigate?: (id: string) => void;
  userName?: string;
  onLogout?: () => void;
  topbarRightSlot?: ReactNode;
  children: ReactNode;
}

const SIDEBAR_COLLAPSE_KEY = 'mp_admin_sidebar_collapsed';

function readInitialCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Desktop-first layout shell for Admin pages with collapsible persistent
 * sidebar, topbar, and accessible skip-to-content navigation.
 */
export function AdminLayout({
  pageTitle,
  navItems,
  onNavigate,
  userName = 'Admin Kantor',
  onLogout,
  topbarRightSlot,
  children,
}: AdminLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readInitialCollapsed);
  const [helpOpen, setHelpOpen] = useState(false);

  const handleToggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        // Ignore storage write errors in restricted modes.
      }
      return next;
    });
  };

  return (
    <div className="min-h-dvh flex bg-[var(--color-bg-page)]">
      <a href="#admin-main-content" className="skip-link visually-hidden">
        Langsung ke konten utama
      </a>

      <Sidebar
        items={navItems}
        onNavigate={onNavigate}
        collapsed={sidebarCollapsed}
        userName={userName}
        userRoleLabel="Administrator"
        onLogout={onLogout}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Topbar
          title={pageTitle}
          onMenuClick={() => setMobileOpen(true)}
          menuExpanded={mobileOpen}
          onSidebarToggle={handleToggleSidebar}
          sidebarCollapsed={sidebarCollapsed}
          onHelpClick={() => setHelpOpen(true)}
          rightSlot={topbarRightSlot}
        />

        <main
          id="admin-main-content"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto"
        >
          {children}
        </main>
      </div>

      <HelpGuideModal
        audience="admin"
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
      />
    </div>
  );
}
