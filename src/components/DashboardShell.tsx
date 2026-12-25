import React, { useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  Copy,
  FileHeart,
  LayoutDashboard,
  LogOut,
  Menu,
  PhoneCall,
  Pill,
  RefreshCw,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAComponents';
import type { LinkedSenior, UserProfile } from '../types/healthcare';

export type NavSection =
  | 'dashboard'
  | 'medicines'
  | 'appointments'
  | 'records'
  | 'contacts'
  | 'sos'
  | 'notifications'
  | 'care_circle';

interface DashboardShellProps {
  user: UserProfile;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  linkedSeniors: LinkedSenior[];
  selectedSeniorId: string | null;
  onSelectSenior: (seniorId: string) => void;
  activeSenior: UserProfile | null;
  activeSosCount: number;
  unreadNotifCount: number;
  refreshing: boolean;
  onRefresh: () => void;
  onQuickSos: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const ROLE_AVATARS: Record<UserProfile['role'], string> = {
  elderly: '/src/assets/images/avatar_elderly_user_1797322839586.jpg',
  family: '/src/assets/images/avatar_family_user_1797322838733.jpg',
  caregiver: '/src/assets/images/avatar_caregiver_user_1797322838852.jpg',
};

const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  medicines: 'Medicine Schedule',
  appointments: 'Appointments',
  records: 'Health Records',
  contacts: 'Emergency Contacts',
  sos: 'SOS Alerts',
  notifications: 'Notifications',
  care_circle: 'Care Circle & Setup',
};

export const DashboardShell: React.FC<DashboardShellProps> = ({
  user,
  activeSection,
  onSelectSection,
  linkedSeniors,
  selectedSeniorId,
  onSelectSenior,
  activeSenior,
  activeSosCount,
  unreadNotifCount,
  refreshing,
  onRefresh,
  onQuickSos,
  onLogout,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    urgent?: boolean;
  }> = [
    {
      id: 'dashboard',
      label:
        user.role === 'elderly'
          ? 'Elderly Dashboard'
          : user.role === 'family'
          ? 'Family Dashboard'
          : 'Caregiver Dashboard',
      icon: LayoutDashboard,
    },
    { id: 'medicines', label: 'Medicines', icon: Pill },
    { id: 'appointments', label: 'Appointments', icon: Calendar },
    { id: 'records', label: 'Health Records', icon: FileHeart },
    { id: 'contacts', label: 'Emergency Contacts', icon: PhoneCall },
    {
      id: 'sos',
      label: 'SOS Alerts',
      icon: ShieldAlert,
      count: activeSosCount > 0 ? activeSosCount : undefined,
      urgent: activeSosCount > 0,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      count: unreadNotifCount > 0 ? unreadNotifCount : undefined,
    },
    { id: 'care_circle', label: 'Care Circle & Setup', icon: Users },
  ];

  const handleCopyCode = async () => {
    const code = activeSenior?.careCode || user.careCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard fallback ignored safely
    }
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-[#DCE6DF]">
      {/* Brand */}
      <div className="px-5 h-16 flex items-center justify-between border-b border-[#DCE6DF]">
        <span className="font-display text-base font-bold tracking-tight text-[#12261C] whitespace-nowrap">
          Senior Well Guard
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-[#4A6054] hover:bg-[#EFF5F1] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* User & Senior Context */}
      <div className="px-5 py-4 border-b border-[#DCE6DF] space-y-3">
        <div className="flex items-center gap-3">
          <img
            src={ROLE_AVATARS[user.role]}
            alt={user.fullName}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-full object-cover border border-[#DCE6DF] shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#12261C] truncate">{user.fullName}</p>
            <p className="text-xs text-[#667C70] capitalize">{user.role} account</p>
          </div>
        </div>

        {/* Senior Switcher for Family / Caregiver */}
        {user.role !== 'elderly' && linkedSeniors.length > 0 && (
          <div>
            <label htmlFor="senior-switcher" className="block text-[11px] font-medium text-[#667C70] mb-1">
              Active Senior Profile
            </label>
            <select
              id="senior-switcher"
              value={selectedSeniorId ?? ''}
              onChange={(e) => onSelectSenior(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#C3D4C8] bg-[#F6FAF7] text-[#12261C]"
            >
              {linkedSeniors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.relationship})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Care Code readout */}
        {(activeSenior?.careCode || user.careCode) && (
          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <span className="text-[#667C70]">
              Care Code:{' '}
              <span className="font-mono font-semibold text-[#12261C] tabular-nums">
                {activeSenior?.careCode || user.careCode}
              </span>
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              aria-label="Copy care code"
              className="inline-flex items-center gap-1 text-[#15803D] hover:text-[#166534] font-medium cursor-pointer"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#E8F5EC] text-[#166534] font-semibold'
                  : 'text-[#4A6054] hover:bg-[#F6FAF7] hover:text-[#12261C]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    item.urgent ? 'text-[#DC2626]' : active ? 'text-[#15803D]' : 'text-[#667C70]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    item.urgent ? 'text-[#DC2626]' : 'text-[#15803D]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Install & Sign Out */}
      <div className="p-4 border-t border-[#DCE6DF] space-y-2">
        <PWAInstallButton variant="sidebar" />
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-medium text-[#4A6054] hover:text-[#12261C] hover:bg-[#EFF5F1] rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6FAF7] text-[#12261C] flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[82vw] h-full shadow-xl">{renderSidebarContent()}</div>
          <div
            className="flex-1 bg-[#12261C]/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Workspace Top Header (< 64px height to respect mobile sticky budget) */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-[#DCE6DF] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#4A6054] hover:bg-[#EFF5F1] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#667C70] whitespace-nowrap">
                {activeSenior ? activeSenior.fullName : user.fullName}
              </span>
              <span className="hidden sm:inline text-[#C3D4C8]" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-[#12261C] truncate">
                {SECTION_LABELS[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Refresh healthcare data"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#4A6054] hover:text-[#12261C] bg-[#F6FAF7] hover:bg-[#EFF5F1] border border-[#DCE6DF] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            {activeSenior && (
              <button
                type="button"
                onClick={onQuickSos}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>SOS Alert</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
};
