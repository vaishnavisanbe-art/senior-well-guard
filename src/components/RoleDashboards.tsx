import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Calendar,
  CheckCircle2,
  HeartPulse,
  PhoneCall,
  Pill,
  Plus,
  Send,
  ShieldAlert,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { buildTelUri, sanitizePhoneForTel } from '../lib/telDialer';
import { getBrowserTimeZone } from '../lib/appointmentReminders';
import { VitalsTrendChart } from './VitalsTrendChart';
import type { NavSection } from './DashboardShell';
import type {
  DashboardBundle,
  LinkedSenior,
  MedicineStatus,
  SosDispatchResult,
  SosStatus,
  UserProfile,
} from '../types/healthcare';

interface RoleDashboardsProps {
  user: UserProfile;
  bundle: DashboardBundle | null;
  linkedSeniors: LinkedSenior[];
  selectedSeniorId: string | null;
  onSelectSenior: (id: string) => void;
  onNavigate: (section: NavSection) => void;
  onMedicineStatusChange: (id: string, status: MedicineStatus) => Promise<void>;
  onTriggerSos: (payload: {
    severity: 'urgent' | 'critical';
    message: string;
    location: string;
    calledContactName?: string | null;
    calledContactPhone?: string | null;
    callConfirmed?: boolean;
  }) => Promise<SosDispatchResult | void>;
  onConfirmSosCall: (
    id: string,
    calledContactName: string,
    calledContactPhone: string,
    callConfirmed: boolean
  ) => Promise<void>;
  onUpdateSos: (id: string, status: SosStatus, notes: string) => Promise<void>;
  onSendCareNote: (title: string, message: string) => Promise<void>;
  onLinkSenior: (code: string, relationship: string) => Promise<void>;
  onCreateManagedSenior: (payload: {
    fullName: string;
    phone: string;
    dateOfBirth: string;
    bloodGroup: string;
    medicalSummary: string;
    relationship: string;
    includeStarterPlan: boolean;
  }) => Promise<void>;
}

export const RoleDashboards: React.FC<RoleDashboardsProps> = ({
  user,
  bundle,
  linkedSeniors,
  selectedSeniorId,
  onSelectSenior,
  onNavigate,
  onMedicineStatusChange,
  onTriggerSos,
  onConfirmSosCall,
  onUpdateSos,
  onSendCareNote,
  onLinkSenior,
  onCreateManagedSenior,
}) => {
  // Onboarding form states for Family/Caregiver without a linked senior
  const [onboardingTab, setOnboardingTab] = useState<'code' | 'create'>('code');
  const [careCodeInput, setCareCodeInput] = useState('');
  const [linkRelation, setLinkRelation] = useState(
    user.role === 'family' ? 'Family Member' : 'Assigned Caregiver'
  );
  const [newSeniorName, setNewSeniorName] = useState('');
  const [newSeniorPhone, setNewSeniorPhone] = useState('');
  const [newSeniorBlood, setNewSeniorBlood] = useState('O+');
  const [newSeniorSummary, setNewSeniorSummary] = useState('');
  const [starterPlan, setStarterPlan] = useState(true);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);

  // Elderly SOS & dialer state
  const [sosMessage, setSosMessage] = useState('Need immediate assistance');
  const [sosLocation, setSosLocation] = useState('Home Living Room');
  const [sosDispatching, setSosDispatching] = useState(false);
  const [selectedSosContactId, setSelectedSosContactId] = useState('');
  const [dialerPrompt, setDialerPrompt] = useState<{
    name: string;
    phone: string;
    confirmed: boolean;
  } | null>(null);
  const [dialerError, setDialerError] = useState<string | null>(null);
  const [sosFeedback, setSosFeedback] = useState<SosDispatchResult | null>(null);

  // Family Care Note state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteMessage, setNoteMessage] = useState('');
  const [sendingNote, setSendingNote] = useState(false);

  useEffect(() => {
    const contacts = bundle?.emergencyContacts ?? [];
    if (contacts.length === 0) {
      setSelectedSosContactId('');
      return;
    }
    if (!contacts.some((c) => c.id === selectedSosContactId)) {
      setSelectedSosContactId((contacts.find((c) => c.isPrimary) ?? contacts[0]).id);
    }
  }, [bundle?.emergencyContacts, selectedSosContactId]);

  // If Family or Caregiver has no linked seniors yet, show focused real onboarding
  if (!bundle && user.role !== 'elderly') {
    const handleLinkSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setOnboardingError(null);
      setOnboardingBusy(true);
      try {
        await onLinkSenior(careCodeInput, linkRelation);
        setCareCodeInput('');
      } catch (err) {
        setOnboardingError(err instanceof Error ? err.message : 'Unable to link senior.');
      } finally {
        setOnboardingBusy(false);
      }
    };

    const handleCreateSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setOnboardingError(null);
      setOnboardingBusy(true);
      try {
        await onCreateManagedSenior({
          fullName: newSeniorName,
          phone: newSeniorPhone,
          dateOfBirth: '',
          bloodGroup: newSeniorBlood,
          medicalSummary: newSeniorSummary,
          relationship: linkRelation,
          includeStarterPlan: starterPlan,
        });
      } catch (err) {
        setOnboardingError(err instanceof Error ? err.message : 'Unable to create senior profile.');
      } finally {
        setOnboardingBusy(false);
      }
    };

    return (
      <div className="max-w-2xl mx-auto bg-white border border-[#DCE6DF] rounded-2xl p-6 sm:p-8">
        <h2 className="font-display text-2xl font-bold text-[#12261C]">
          Connect to a Senior Care Profile
        </h2>
        <p className="mt-2 text-sm text-[#4A6054] leading-relaxed">
          Link an existing elderly account using their Care Code, or register a new senior profile
          to manage their medications, appointments, vitals, and SOS alerts right away.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-1 p-1 bg-[#EFF5F1] rounded-lg">
          <button
            type="button"
            onClick={() => {
              setOnboardingTab('code');
              setOnboardingError(null);
            }}
            className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
              onboardingTab === 'code'
                ? 'bg-white text-[#12261C] shadow-xs'
                : 'text-[#4A6054] hover:text-[#12261C]'
            }`}
          >
            Link via Care Code
          </button>
          <button
            type="button"
            onClick={() => {
              setOnboardingTab('create');
              setOnboardingError(null);
            }}
            className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
              onboardingTab === 'create'
                ? 'bg-white text-[#12261C] shadow-xs'
                : 'text-[#4A6054] hover:text-[#12261C]'
            }`}
          >
            Register Managed Senior
          </button>
        </div>

        {onboardingError && (
          <div className="mt-4 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C]">
            {onboardingError}
          </div>
        )}

        {onboardingTab === 'code' ? (
          <form onSubmit={handleLinkSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="onboard-code" className="block text-xs font-semibold text-[#12261C] mb-1">
                Senior Care Code
              </label>
              <input
                id="onboard-code"
                type="text"
                required
                value={careCodeInput}
                onChange={(e) => setCareCodeInput(e.target.value.toUpperCase())}
                placeholder="SWG-4829"
                className="w-full px-3.5 py-2.5 text-sm font-mono uppercase rounded-lg border border-[#C3D4C8]"
              />
            </div>
            <div>
              <label htmlFor="onboard-rel" className="block text-xs font-semibold text-[#12261C] mb-1">
                Your Relationship / Role
              </label>
              <input
                id="onboard-rel"
                type="text"
                required
                value={linkRelation}
                onChange={(e) => setLinkRelation(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
              />
            </div>
            <button
              type="submit"
              disabled={onboardingBusy}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{onboardingBusy ? 'Linking...' : 'Link Senior Profile'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="new-senior-name" className="block text-xs font-semibold text-[#12261C] mb-1">
                  Senior Full Name
                </label>
                <input
                  id="new-senior-name"
                  type="text"
                  required
                  value={newSeniorName}
                  onChange={(e) => setNewSeniorName(e.target.value)}
                  placeholder="e.g. Robert Patel"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div>
                <label htmlFor="new-senior-rel" className="block text-xs font-semibold text-[#12261C] mb-1">
                  Your Relationship
                </label>
                <input
                  id="new-senior-rel"
                  type="text"
                  required
                  value={linkRelation}
                  onChange={(e) => setLinkRelation(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="new-senior-phone" className="block text-xs font-semibold text-[#12261C] mb-1">
                  Phone Number
                </label>
                <input
                  id="new-senior-phone"
                  type="tel"
                  value={newSeniorPhone}
                  onChange={(e) => setNewSeniorPhone(e.target.value)}
                  placeholder="Enter phone number with country code"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div>
                <label htmlFor="new-senior-blood" className="block text-xs font-semibold text-[#12261C] mb-1">
                  Blood Group
                </label>
                <select
                  id="new-senior-blood"
                  value={newSeniorBlood}
                  onChange={(e) => setNewSeniorBlood(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                >
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="new-senior-summary" className="block text-xs font-semibold text-[#12261C] mb-1">
                Medical Summary / Key Conditions
              </label>
              <textarea
                id="new-senior-summary"
                rows={2}
                value={newSeniorSummary}
                onChange={(e) => setNewSeniorSummary(e.target.value)}
                placeholder="Hypertension (controlled), Type 2 Diabetes"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
              />
            </div>
            <label className="flex items-start gap-2.5 text-xs text-[#4A6054] cursor-pointer">
              <input
                type="checkbox"
                checked={starterPlan}
                onChange={(e) => setStarterPlan(e.target.checked)}
                className="mt-0.5 accent-[#15803D] w-4 h-4"
              />
              <span>Pre-fill starter care plan (medicines, appointments, vitals & emergency contacts)</span>
            </label>
            <button
              type="submit"
              disabled={onboardingBusy}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{onboardingBusy ? 'Creating...' : 'Create Senior Profile'}</span>
            </button>
          </form>
        )}
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 bg-[#EFF5F1] rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-32 bg-[#EFF5F1] rounded-xl" />
          <div className="h-32 bg-[#EFF5F1] rounded-xl" />
          <div className="h-32 bg-[#EFF5F1] rounded-xl" />
        </div>
      </div>
    );
  }

  const takenCount = bundle.medicines.filter((m) => m.status === 'taken').length;
  const pendingCount = bundle.medicines.filter((m) => m.status === 'pending').length;
  const missedCount = bundle.medicines.filter((m) => m.status === 'missed').length;
  const totalMeds = bundle.medicines.length;
  const adherencePct = totalMeds > 0 ? Math.round((takenCount / totalMeds) * 100) : 100;

  const upcomingAppts = bundle.appointments.filter((a) => a.status === 'scheduled');
  const activeAlerts = bundle.sosAlerts.filter((a) => a.status !== 'resolved');
  const latestVital = bundle.healthRecords.find((r) => r.systolicBp !== null || r.heartRate !== null);
  const primaryContact =
    bundle.emergencyContacts.find((c) => c.isPrimary) ?? bundle.emergencyContacts[0];
  const selectedSosContact =
    bundle.emergencyContacts.find((c) => c.id === selectedSosContactId) ?? primaryContact ?? null;
  const selectedSosPhone = selectedSosContact
    ? sanitizePhoneForTel(selectedSosContact.phone)
    : null;
  const selectedSosTelUri = selectedSosContact ? buildTelUri(selectedSosContact.phone) : null;

  const handleDialerLinkClick = () => {
    setDialerError(null);
    if (!selectedSosContact || !selectedSosPhone) {
      setDialerError('Save a valid emergency contact phone number first.');
      return;
    }
    setDialerPrompt({
      name: selectedSosContact.name,
      phone: selectedSosPhone,
      confirmed: false,
    });
  };

  const handleQuickSosSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSosDispatching(true);
    try {
      const res = await onTriggerSos({
        severity: 'critical',
        message: sosMessage.trim() || 'Emergency SOS triggered',
        location: sosLocation.trim() || 'Home',
        calledContactName: dialerPrompt?.name ?? selectedSosContact?.name ?? null,
        calledContactPhone: dialerPrompt?.phone ?? selectedSosContact?.phone ?? null,
        callConfirmed: dialerPrompt?.confirmed === true,
      });
      if (res) {
        setSosFeedback(res);
      }
      if (dialerPrompt?.confirmed) {
        setDialerPrompt(null);
      }
    } finally {
      setSosDispatching(false);
    }
  };

  const handleCareNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteMessage.trim()) return;
    setSendingNote(true);
    try {
      await onSendCareNote(noteTitle.trim(), noteMessage.trim());
      setNoteTitle('');
      setNoteMessage('');
    } finally {
      setSendingNote(false);
    }
  };

  // ---------------------------------------------------------------------------
  // 1. ELDERLY DASHBOARD (Large targets, calm high contrast, immediate SOS)
  // ---------------------------------------------------------------------------
  if (user.role === 'elderly') {
    return (
      <div className="space-y-8">
        {/* Greeting + Active SOS Banner if triggered */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-sm text-[#4A6054]">
              Elderly Care Dashboard · Care Code{' '}
              <span className="font-mono font-semibold text-[#12261C]">{bundle.senior.careCode}</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#12261C] mt-1">
              Good day, {bundle.senior.fullName}
            </h2>
          </div>
          {selectedSosContact && selectedSosTelUri && (
            <a
              href={selectedSosTelUri}
              onClick={handleDialerLinkClick}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-3 text-sm font-semibold text-[#15803D] bg-white hover:bg-[#E8F5EC] border border-[#C3D4C8] rounded-xl transition-colors whitespace-nowrap"
            >
              <PhoneCall className="w-4 h-4" />
              <span>Call {selectedSosContact.name}</span>
            </a>
          )}
        </div>

        {activeAlerts.length > 0 && (
          <div className="p-5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#B91C1C]">
                Active SOS Alert Saved ({activeAlerts[0].status.toUpperCase()})
              </p>
              <p className="text-sm text-[#7F1D1D] mt-1">
                {activeAlerts[0].message} · {activeAlerts[0].location}
              </p>
              <p className="text-xs text-[#991B1B] mt-1">
                {activeAlerts[0].callConfirmed
                  ? `Call confirmed placed to ${activeAlerts[0].calledContactName} (${activeAlerts[0].calledContactPhone}).`
                  : 'Emergency call not confirmed as placed yet.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!activeAlerts[0].callConfirmed && selectedSosContact && (
                <button
                  type="button"
                  onClick={() =>
                    onConfirmSosCall(
                      activeAlerts[0].id,
                      activeAlerts[0].calledContactName || selectedSosContact.name,
                      activeAlerts[0].calledContactPhone || selectedSosContact.phone,
                      true
                    )
                  }
                  className="px-3.5 py-2 text-xs font-semibold text-[#15803D] bg-white border border-[#BBF7D0] hover:bg-[#E8F5EC] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Confirm Call Placed
                </button>
              )}
              <button
                type="button"
                onClick={() => onUpdateSos(activeAlerts[0].id, 'resolved', 'Marked safe by senior')}
                className="px-4 py-2.5 text-sm font-semibold text-[#12261C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg whitespace-nowrap cursor-pointer"
              >
                I am Safe — Resolve Alert
              </button>
            </div>
          </div>
        )}

        {/* Primary Focal Row: Today's Medicines + Emergency SOS Dispatch */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Today's Medicines Checklist */}
          <section className="lg:col-span-7 bg-white border border-[#DCE6DF] rounded-2xl p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#DCE6DF]">
              <div>
                <h3 className="font-display text-lg font-bold text-[#12261C]">Today&apos;s Medicines</h3>
                <p className="text-xs text-[#667C70] mt-0.5 tabular-nums">
                  {takenCount} of {totalMeds} taken · {pendingCount} pending
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('medicines')}
                className="text-sm font-semibold text-[#15803D] hover:underline whitespace-nowrap cursor-pointer"
              >
                Manage All
              </button>
            </div>

            {bundle.medicines.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm text-[#4A6054]">No medicines scheduled yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('medicines')}
                  className="mt-3 px-4 py-2 text-sm font-semibold text-white bg-[#15803D] rounded-lg cursor-pointer"
                >
                  Add First Medicine
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#DCE6DF]">
                {bundle.medicines.map((med) => (
                  <div
                    key={med.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-[#12261C]">{med.name}</p>
                      <p className="text-sm text-[#4A6054] tabular-nums">
                        {med.dosage} · {med.scheduleTime} ({med.timeOfDay})
                      </p>
                      {med.instructions && (
                        <p className="text-xs text-[#667C70] mt-1">{med.instructions}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onMedicineStatusChange(med.id, med.status === 'taken' ? 'pending' : 'taken')
                      }
                      className={`min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        med.status === 'taken'
                          ? 'bg-[#E8F5EC] text-[#166534] border border-[#BBF7D0]'
                          : 'bg-[#15803D] hover:bg-[#166534] text-white'
                      }`}
                    >
                      {med.status === 'taken' ? 'Taken (Undo)' : 'Mark as Taken'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Dedicated Emergency SOS & Dialer Panel */}
          <section className="lg:col-span-5 bg-white border-2 border-[#FCA5A5] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-[#DC2626]">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <h3 className="font-display text-lg font-bold text-[#12261C]">
                  Emergency SOS &amp; Call
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('sos')}
                className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
              >
                SOS History
              </button>
            </div>
            <p className="text-sm text-[#4A6054] leading-relaxed">
              Two separate actions: tap <strong>Call</strong> to open your phone dialer with your
              saved number, or send an <strong>SOS Alert</strong> to save an alert in Firebase for
              your care circle (sending an alert does not place a call).
            </p>

            {/* Saved Emergency Number Selector + Dialer */}
            <div className="p-3.5 rounded-xl bg-[#FEF2F2]/60 border border-[#FECACA] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="elderly-sos-contact"
                  className="text-xs font-semibold text-[#12261C]"
                >
                  Emergency Number (from Profile)
                </label>
                <button
                  type="button"
                  onClick={() => onNavigate('contacts')}
                  className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                >
                  Manage Contacts
                </button>
              </div>
              {bundle.emergencyContacts.length === 0 ? (
                <div className="space-y-2">
                  <p className="text-xs text-[#B91C1C]">
                    No emergency phone number saved in your profile yet. Add a real number in
                    Emergency Contacts to enable direct calling.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('contacts')}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Emergency Contact</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    id="elderly-sos-contact"
                    value={selectedSosContact?.id ?? ''}
                    onChange={(e) => {
                      setSelectedSosContactId(e.target.value);
                      setDialerPrompt(null);
                      setDialerError(null);
                    }}
                    className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-xs rounded-lg border border-[#C3D4C8] bg-white text-[#12261C]"
                  >
                    {bundle.emergencyContacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                  {selectedSosTelUri && selectedSosContact ? (
                    <a
                      href={selectedSosTelUri}
                      onClick={handleDialerLinkClick}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-bold text-[#12261C] bg-white hover:bg-[#EFF5F1] border border-[#C3D4C8] rounded-lg whitespace-nowrap"
                    >
                      <PhoneCall className="w-3.5 h-3.5 text-[#15803D]" />
                      <span>Call Now</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center justify-center min-h-[44px] px-3.5 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg whitespace-nowrap">
                      Invalid phone number
                    </span>
                  )}
                </div>
              )}

              {dialerError && <p className="text-xs text-[#B91C1C]">{dialerError}</p>}

              {dialerPrompt && (
                <div className="p-2.5 rounded-lg bg-white border border-[#FDE68A] space-y-2 text-xs">
                  <p className="font-semibold text-[#12261C]">
                    {dialerPrompt.confirmed
                      ? `Call confirmed to ${dialerPrompt.name} (${dialerPrompt.phone}).`
                      : `Dialer opened for ${dialerPrompt.name}. Confirm only if you placed the call:`}
                  </p>
                  {!dialerPrompt.confirmed && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDialerPrompt((p) => (p ? { ...p, confirmed: true } : null))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#15803D] rounded-md cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Confirm Call Placed</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDialerPrompt(null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#4A6054] bg-[#EFF5F1] rounded-md cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>Not Placed</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleQuickSosSubmit} className="space-y-3">
              <div>
                <label htmlFor="elderly-sos-msg" className="block text-xs font-semibold text-[#12261C] mb-1">
                  What happened?
                </label>
                <input
                  id="elderly-sos-msg"
                  type="text"
                  value={sosMessage}
                  onChange={(e) => setSosMessage(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div>
                <label htmlFor="elderly-sos-loc" className="block text-xs font-semibold text-[#12261C] mb-1">
                  Your Location
                </label>
                <input
                  id="elderly-sos-loc"
                  type="text"
                  value={sosLocation}
                  onChange={(e) => setSosLocation(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <button
                type="submit"
                disabled={sosDispatching}
                className="w-full min-h-[56px] py-3.5 px-4 text-base font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {sosDispatching ? 'Sending SOS Alert...' : 'SOS — Send Emergency Alert'}
              </button>
            </form>

            {sosFeedback && (
              <p className="text-xs text-[#4A6054] bg-[#F6FAF7] border border-[#DCE6DF] rounded-lg p-2.5">
                SOS alert saved in Firebase Cloud Firestore · In-app alerts queued for{' '}
                {sosFeedback.notifiedRecipientCount} recipient(s) · Actual phone call:{' '}
                {sosFeedback.alert.callConfirmed
                  ? 'Confirmed placed by you.'
                  : 'Not placed or not confirmed yet (use the Call button above to dial).'}
              </p>
            )}
          </section>
        </div>

        {/* Secondary Summary Row: Next Appointment + Latest Vitals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="bg-white border border-[#DCE6DF] rounded-2xl p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#15803D]" />
                <h3 className="font-display text-base font-bold text-[#12261C]">Next Appointment</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('appointments')}
                className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
              >
                View Calendar
              </button>
            </div>
            {upcomingAppts[0] ? (
              <div>
                <p className="text-base font-semibold text-[#12261C]">{upcomingAppts[0].title}</p>
                <p className="text-sm text-[#4A6054] mt-1">
                  {upcomingAppts[0].doctorName} · {upcomingAppts[0].clinicName || upcomingAppts[0].specialty}
                </p>
                <p className="text-sm font-mono font-medium text-[#15803D] mt-2 tabular-nums">
                  {upcomingAppts[0].appointmentDate} at {upcomingAppts[0].appointmentTime}
                </p>
                {upcomingAppts[0].reminderEnabled !== false && (
                  <p className="inline-flex items-center gap-1.5 text-xs text-[#15803D] mt-1.5">
                    <BellRing className="w-3.5 h-3.5" />
                    <span>
                      Reminder {upcomingAppts[0].reminderMinutesBefore ?? 30}m before ·{' '}
                      {upcomingAppts[0].timezone || getBrowserTimeZone()}
                    </span>
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-[#667C70]">No upcoming appointments scheduled.</p>
            )}
          </section>

          <section className="bg-white border border-[#DCE6DF] rounded-2xl p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-[#15803D]" />
                <h3 className="font-display text-base font-bold text-[#12261C]">Latest Vitals</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('records')}
                className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
              >
                Log Vitals
              </button>
            </div>
            {latestVital ? (
              <div className="grid grid-cols-3 gap-4 tabular-nums">
                <div>
                  <p className="text-xs text-[#667C70]">Blood Pressure</p>
                  <p className="font-mono text-lg font-semibold text-[#12261C] mt-0.5">
                    {latestVital.systolicBp ?? '--'}/{latestVital.diastolicBp ?? '--'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#667C70]">Heart Rate</p>
                  <p className="font-mono text-lg font-semibold text-[#12261C] mt-0.5">
                    {latestVital.heartRate ?? '--'} bpm
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#667C70]">SpO2</p>
                  <p className="font-mono text-lg font-semibold text-[#12261C] mt-0.5">
                    {latestVital.oxygenLevel ?? '--'}%
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#667C70]">No vitals recorded yet.</p>
            )}
          </section>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. FAMILY & 3. CAREGIVER DASHBOARDS (Distinct focus & controls)
  // ---------------------------------------------------------------------------
  const isCaregiver = user.role === 'caregiver';

  return (
    <div className="space-y-8">
      {/* Header & Caregiver Multi-Patient Roster Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#4A6054]">
            {isCaregiver ? 'Caregiver Clinical Workspace' : 'Family Monitoring Dashboard'} ·{' '}
            <span className="font-mono text-xs text-[#12261C]">{bundle.senior.careCode}</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#12261C] mt-1">
            Monitoring {bundle.senior.fullName}
          </h2>
          {bundle.senior.medicalSummary && (
            <p className="text-sm text-[#4A6054] mt-1">{bundle.senior.medicalSummary}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('records')}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {isCaregiver ? 'Log Clinical Vitals' : 'View Health Records'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('care_circle')}
            className="px-4 py-2 text-sm font-semibold text-[#12261C] bg-white hover:bg-[#EFF5F1] border border-[#C3D4C8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Link Another Senior
          </button>
        </div>
      </div>

      {/* Caregiver Multi-Senior Roster Bar */}
      {isCaregiver && linkedSeniors.length > 0 && (
        <section className="bg-white border border-[#DCE6DF] rounded-xl p-4">
          <div className="flex items-center justify-between gap-4 mb-3">
            <span className="text-xs font-semibold text-[#4A6054]">
              Assigned Seniors Roster ({linkedSeniors.length})
            </span>
            <button
              type="button"
              onClick={() => onNavigate('care_circle')}
              className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
            >
              Add / Link Senior
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {linkedSeniors.map((senior) => {
              const selected = senior.id === selectedSeniorId;
              return (
                <button
                  key={senior.id}
                  type="button"
                  onClick={() => onSelectSenior(senior.id)}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#E8F5EC] border-[#15803D]'
                      : 'bg-[#F6FAF7] border-[#DCE6DF] hover:border-[#C3D4C8]'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#12261C] truncate">{senior.fullName}</p>
                  <p className="text-xs text-[#667C70] mt-0.5 tabular-nums">
                    {senior.careCode} · Blood {senior.bloodGroup || 'N/A'} · {senior.relationship}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Urgent SOS Triage Banner */}
      {activeAlerts.length > 0 && (
        <section className="p-5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] space-y-3">
          <div className="flex items-center gap-2 text-[#B91C1C]">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h3 className="font-display font-bold text-base">
              {activeAlerts.length} Active SOS Alert{activeAlerts.length > 1 ? 's' : ''} Requiring
              Response
            </h3>
          </div>
          <div className="divide-y divide-[#FECACA]">
            {activeAlerts.map((alert) => (
              <div
                key={alert.id}
                className="pt-3 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[#7F1D1D]">
                    {alert.message}{' '}
                    <span className="font-mono text-xs uppercase">({alert.severity})</span>
                  </p>
                  <p className="text-xs text-[#991B1B] mt-0.5">
                    Location: {alert.location} · Status: {alert.status} · Triggered by{' '}
                    {alert.triggeredByName}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {alert.status === 'active' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSos(alert.id, 'acknowledged', `Acknowledged by ${user.fullName}`)
                      }
                      className="px-3.5 py-2 text-xs font-semibold text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEE2E2] rounded-lg cursor-pointer"
                    >
                      Acknowledge
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSos(alert.id, 'resolved', `Resolved by ${user.fullName}`)
                    }
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                  >
                    Mark Resolved
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Flat 4-Metric Clinical KPI Strip (Zero Nested Cards) */}
      <div className="bg-white border border-[#DCE6DF] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#DCE6DF]">
        <div className="p-5">
          <p className="text-xs text-[#667C70]">Medication Adherence</p>
          <p className="font-mono text-2xl font-bold text-[#12261C] mt-1 tabular-nums">
            {adherencePct}%
          </p>
          <p className="text-xs text-[#4A6054] mt-1 tabular-nums">
            {takenCount} taken · {pendingCount} due · {missedCount} missed
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#667C70]">Upcoming Visits</p>
          <p className="font-mono text-2xl font-bold text-[#12261C] mt-1 tabular-nums">
            {upcomingAppts.length}
          </p>
          <p className="text-xs text-[#4A6054] mt-1 truncate">
            {upcomingAppts[0] ? `Next: ${upcomingAppts[0].appointmentDate}` : 'None scheduled'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#667C70]">Latest Blood Pressure</p>
          <p className="font-mono text-2xl font-bold text-[#12261C] mt-1 tabular-nums">
            {latestVital?.systolicBp ? `${latestVital.systolicBp}/${latestVital.diastolicBp}` : '--'}
          </p>
          <p className="text-xs text-[#4A6054] mt-1 tabular-nums">
            HR {latestVital?.heartRate ?? '--'} bpm · SpO2 {latestVital?.oxygenLevel ?? '--'}%
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#667C70]">SOS Alerts</p>
          <p
            className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
              activeAlerts.length > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
            }`}
          >
            {activeAlerts.length} Active
          </p>
          <p className="text-xs text-[#4A6054] mt-1 tabular-nums">
            {bundle.sosAlerts.length} total logged
          </p>
        </div>
      </div>

      {/* Main Workspace Grid: Vitals Chart + Medicine Administration / Family Care Note */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-[#DCE6DF] rounded-xl p-6">
          <VitalsTrendChart records={bundle.healthRecords} />

          <div className="mt-6 pt-5 border-t border-[#DCE6DF]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-sm font-bold text-[#12261C]">
                {isCaregiver ? 'Medication Administration Schedule' : 'Daily Medication Progress'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('medicines')}
                className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
              >
                Edit Schedule
              </button>
            </div>
            <div className="divide-y divide-[#DCE6DF]">
              {bundle.medicines.slice(0, 5).map((med) => (
                <div key={med.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#12261C] truncate">
                      {med.name} <span className="text-[#667C70] font-normal">· {med.dosage}</span>
                    </p>
                    <p className="text-xs text-[#667C70] font-mono tabular-nums">
                      {med.scheduleTime} ({med.timeOfDay})
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {(['taken', 'pending', 'missed'] as MedicineStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onMedicineStatusChange(med.id, st)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                          med.status === st
                            ? st === 'taken'
                              ? 'bg-[#E8F5EC] text-[#166534] font-semibold'
                              : st === 'missed'
                              ? 'bg-[#FEF2F2] text-[#B91C1C] font-semibold'
                              : 'bg-[#FFFBEB] text-[#B45309] font-semibold'
                            : 'text-[#667C70] hover:bg-[#F6FAF7]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {bundle.medicines.length === 0 && (
                <p className="py-4 text-sm text-[#667C70]">No medicines scheduled yet.</p>
              )}
            </div>
          </div>
        </section>

        <div className="lg:col-span-5 space-y-6">
          {/* Upcoming Appointments */}
          <section className="bg-white border border-[#DCE6DF] rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-sm font-bold text-[#12261C]">Upcoming Appointments</h3>
              <button
                type="button"
                onClick={() => onNavigate('appointments')}
                className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            {upcomingAppts.length === 0 ? (
              <p className="text-sm text-[#667C70]">No scheduled visits.</p>
            ) : (
              <div className="divide-y divide-[#DCE6DF]">
                {upcomingAppts.slice(0, 3).map((appt) => (
                  <div key={appt.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-[#12261C]">{appt.title}</p>
                    <p className="text-xs text-[#4A6054] mt-0.5">
                      {appt.doctorName} · {appt.clinicName || appt.specialty}
                    </p>
                    <p className="text-xs font-mono text-[#15803D] mt-1 tabular-nums">
                      {appt.appointmentDate} · {appt.appointmentTime}
                      {appt.reminderEnabled !== false
                        ? ` · Reminder ${appt.reminderMinutesBefore ?? 30}m before`
                        : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Send Direct Care Circle Note */}
          <section className="bg-white border border-[#DCE6DF] rounded-xl p-6">
            <div className="flex items-center gap-2 mb-3">
              <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
              <h3 className="font-display text-sm font-bold text-[#12261C]">
                {isCaregiver ? 'Send Clinical Shift Update' : 'Send Care Note to Circle'}
              </h3>
            </div>
            <form onSubmit={handleCareNoteSubmit} className="space-y-3">
              <input
                type="text"
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder={
                  isCaregiver ? 'e.g. Afternoon vitals & walk completed' : 'e.g. Bringing groceries at 5 PM'
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
              />
              <textarea
                rows={2}
                required
                value={noteMessage}
                onChange={(e) => setNoteMessage(e.target.value)}
                placeholder="Write a brief update for the senior and care team..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
              />
              <button
                type="submit"
                disabled={sendingNote}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingNote ? 'Sending...' : 'Send Notification'}</span>
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};
