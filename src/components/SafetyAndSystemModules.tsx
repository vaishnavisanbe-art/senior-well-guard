import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Database,
  PhoneCall,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { buildTelUri, sanitizePhoneForTel } from '../lib/telDialer';
import type {
  CareTeamMember,
  EmergencyContact,
  IntegrationStatus,
  LinkedSenior,
  NotificationCategory,
  NotificationItem,
  SosAlert,
  SosDispatchResult,
  SosSeverity,
  SosStatus,
  UserProfile,
} from '../types/healthcare';

// =============================================================================
// 9. SOS ALERT MANAGEMENT MODULE
// =============================================================================
interface SosAlertsModuleProps {
  seniorId: string;
  alerts: SosAlert[];
  emergencyContacts: EmergencyContact[];
  onAddEmergencyContact: (data: Omit<EmergencyContact, 'id' | 'updatedAt'>) => Promise<void>;
  onTriggerSos: (payload: {
    severity: SosSeverity;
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
  onDeleteSos: (id: string) => Promise<void>;
}

export const SosAlertsModule: React.FC<SosAlertsModuleProps> = ({
  seniorId,
  alerts,
  emergencyContacts,
  onAddEmergencyContact,
  onTriggerSos,
  onConfirmSosCall,
  onUpdateSos,
  onDeleteSos,
}) => {
  const [severity, setSeverity] = useState<SosSeverity>('critical');
  const [message, setMessage] = useState('Need immediate assistance');
  const [location, setLocation] = useState('Home Residence');
  const [submitting, setSubmitting] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | SosStatus>('all');
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({});

  // Emergency contact selection & quick-add state
  const primaryContact =
    emergencyContacts.find((c) => c.isPrimary) ?? emergencyContacts[0] ?? null;
  const [selectedContactId, setSelectedContactId] = useState<string>(primaryContact?.id ?? '');
  const [quickContactOpen, setQuickContactOpen] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcRel, setQcRel] = useState('Family Responder');
  const [qcPhone, setQcPhone] = useState('');
  const [qcPrimary, setQcPrimary] = useState(true);
  const [qcBusy, setQcBusy] = useState(false);

  // Strict dialer state: opening tel: NEVER auto-confirms call completion
  const [dialerState, setDialerState] = useState<{
    contactName: string;
    contactPhone: string;
    launchedAt: string;
    confirmed: boolean;
    targetAlertId: string | null;
  } | null>(null);
  const [dialerError, setDialerError] = useState<string | null>(null);
  const [lastDispatchResult, setLastDispatchResult] = useState<SosDispatchResult | null>(null);
  const [confirmBusyId, setConfirmBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (emergencyContacts.length === 0) {
      setSelectedContactId('');
      return;
    }
    if (!emergencyContacts.some((c) => c.id === selectedContactId)) {
      setSelectedContactId((emergencyContacts.find((c) => c.isPrimary) ?? emergencyContacts[0]).id);
    }
  }, [emergencyContacts, selectedContactId]);

  const selectedContact =
    emergencyContacts.find((c) => c.id === selectedContactId) ?? primaryContact;
  const selectedContactTelUri = selectedContact ? buildTelUri(selectedContact.phone) : null;

  const handleDialerLinkClick = (
    contact: EmergencyContact,
    targetAlertId: string | null = null
  ) => {
    setDialerError(null);
    const sanitized = sanitizePhoneForTel(contact.phone);
    if (!sanitized) {
      setDialerError(
        `Unable to dial: "${contact.phone}" does not contain a valid dialable phone number.`
      );
      return;
    }
    setDialerState({
      contactName: contact.name,
      contactPhone: sanitized,
      launchedAt: new Date().toISOString(),
      confirmed: false,
      targetAlertId,
    });
  };

  const handleQuickAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qcName.trim() || !qcPhone.trim()) return;
    setQcBusy(true);
    try {
      await onAddEmergencyContact({
        seniorId,
        name: qcName.trim(),
        relationship: qcRel.trim() || 'Emergency Contact',
        phone: qcPhone.trim(),
        email: '',
        isPrimary: qcPrimary,
        notes: 'Added from SOS Emergency Console',
      });
      setQcName('');
      setQcPhone('');
      setQuickContactOpen(false);
    } finally {
      setQcBusy(false);
    }
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    setSubmitting(true);
    try {
      const result = await onTriggerSos({
        severity,
        message: message.trim(),
        location: location.trim() || 'Home Residence',
        calledContactName: dialerState?.contactName ?? selectedContact?.name ?? null,
        calledContactPhone: dialerState?.contactPhone ?? selectedContact?.phone ?? null,
        callConfirmed: dialerState?.confirmed === true,
      });
      if (result) {
        setLastDispatchResult(result);
      }
      if (dialerState?.confirmed) {
        setDialerState(null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPendingCall = async (confirmed: boolean) => {
    if (!dialerState) return;
    if (dialerState.targetAlertId) {
      setConfirmBusyId(dialerState.targetAlertId);
      try {
        await onConfirmSosCall(
          dialerState.targetAlertId,
          dialerState.contactName,
          dialerState.contactPhone,
          confirmed
        );
        setDialerState(null);
      } finally {
        setConfirmBusyId(null);
      }
      return;
    }

    if (confirmed) {
      setDialerState((prev) => (prev ? { ...prev, confirmed: true } : null));
    } else {
      setDialerState(null);
    }
  };

  const filtered = alerts.filter((a) => statusFilter === 'all' || a.status === statusFilter);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#12261C]">
          SOS Emergency Calling &amp; Alert Management
        </h2>
        <p className="text-sm text-[#4A6054]">
          Save emergency numbers, open your phone dialer, dispatch SOS alerts to linked family
          members in Cloud Firestore, and confirm whether an emergency call was placed.
        </p>
      </div>

      {/* Prominent SOS Emergency Calling & Alert Panel */}
      <section className="bg-white border-2 border-[#FCA5A5] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[#DC2626]">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <div>
              <h3 className="font-display text-lg font-bold text-[#12261C]">
                Emergency SOS &amp; Phone Dialer
              </h3>
              <p className="text-xs text-[#4A6054]">
                Calling via the <span className="font-mono">tel:</span> link opens your phone dialer
                directly. Sending an SOS alert only saves the record in Firebase—a call is never
                marked completed unless you explicitly confirm it.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setQuickContactOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#15803D] bg-[#F6FAF7] hover:bg-[#E8F5EC] border border-[#C3D4C8] rounded-lg whitespace-nowrap cursor-pointer self-start"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{quickContactOpen ? 'Close Contact Form' : 'Quick Add Emergency Number'}</span>
          </button>
        </div>

        {/* Inline Quick-Add Emergency Contact Form */}
        {quickContactOpen && (
          <form
            onSubmit={handleQuickAddContact}
            className="p-4 rounded-xl bg-[#F6FAF7] border border-[#DCE6DF] grid grid-cols-1 sm:grid-cols-12 gap-3"
          >
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-[#12261C] mb-1">
                Contact Name
              </label>
              <input
                type="text"
                required
                value={qcName}
                onChange={(e) => setQcName(e.target.value)}
                placeholder="e.g. Rohan Sharma"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8] bg-white"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-[#12261C] mb-1">
                Relationship
              </label>
              <input
                type="text"
                value={qcRel}
                onChange={(e) => setQcRel(e.target.value)}
                placeholder="Son / Doctor"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8] bg-white"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-[#12261C] mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                required
                value={qcPhone}
                onChange={(e) => setQcPhone(e.target.value)}
                placeholder="Enter real number with country code"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8] bg-white"
              />
            </div>
            <div className="sm:col-span-3 flex flex-col justify-end gap-2">
              <label className="flex items-center gap-1.5 text-xs text-[#12261C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={qcPrimary}
                  onChange={(e) => setQcPrimary(e.target.checked)}
                  className="accent-[#15803D] w-3.5 h-3.5"
                />
                <span>Primary number</span>
              </label>
              <button
                type="submit"
                disabled={qcBusy}
                className="w-full py-2 px-3 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                {qcBusy ? 'Saving...' : 'Save Contact'}
              </button>
            </div>
          </form>
        )}

        {/* Contact Selector + Phone Dialer Launch */}
        <div className="p-4 rounded-xl bg-[#FEF2F2]/60 border border-[#FECACA] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex-1 min-w-0">
            <label
              htmlFor="sos-contact-select"
              className="block text-xs font-semibold text-[#12261C] mb-1.5"
            >
              Emergency Contact for Phone Dialer
            </label>
            {emergencyContacts.length === 0 ? (
              <p className="text-sm text-[#B91C1C]">
                No emergency numbers saved yet. Use &ldquo;Quick Add Emergency Number&rdquo; above to
                save one.
              </p>
            ) : (
              <select
                id="sos-contact-select"
                value={selectedContact?.id ?? ''}
                onChange={(e) => {
                  setSelectedContactId(e.target.value);
                  setDialerState(null);
                  setDialerError(null);
                }}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8] bg-white text-[#12261C]"
              >
                {emergencyContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.relationship || 'Contact'}) — {c.phone}
                    {c.isPrimary ? ' ★ Primary' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {selectedContact && selectedContactTelUri ? (
            <a
              href={selectedContactTelUri}
              onClick={() => handleDialerLinkClick(selectedContact, null)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-bold text-[#12261C] bg-white hover:bg-[#EFF5F1] border border-[#C3D4C8] rounded-xl whitespace-nowrap"
            >
              <PhoneCall className="w-4 h-4 text-[#15803D]" />
              <span>Call {selectedContact.name} ({selectedContact.phone})</span>
            </a>
          ) : (
            <span className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-bold text-[#12261C] bg-white opacity-50 border border-[#C3D4C8] rounded-xl whitespace-nowrap">
              <PhoneCall className="w-4 h-4 text-[#667C70]" />
              <span>
                {selectedContact ? 'Invalid phone number' : 'Save a contact to call'}
              </span>
            </span>
          )}
        </div>

        {dialerError && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]">
            {dialerError}
          </div>
        )}

        {/* Strict Post-Dial Explicit Call Confirmation Prompt */}
        {dialerState && (
          <div
            className={`p-4 rounded-xl border ${
              dialerState.confirmed
                ? 'bg-[#E8F5EC] border-[#BBF7D0]'
                : 'bg-[#FFFBEB] border-[#FDE68A]'
            } flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
          >
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-[#12261C]">
                {dialerState.confirmed
                  ? `Call Confirmed by You: ${dialerState.contactName} (${dialerState.contactPhone})`
                  : `Phone Dialer Opened for ${dialerState.contactName} (${dialerState.contactPhone})`}
              </p>
              <p className="text-xs text-[#4A6054]">
                {dialerState.confirmed
                  ? 'Your confirmation will be attached when you trigger the SOS alert below.'
                  : 'Opening the dialer does not verify the call connected. Please confirm below only if you actually placed the call.'}
              </p>
            </div>

            {!dialerState.confirmed && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={confirmBusyId !== null}
                  onClick={() => handleConfirmPendingCall(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Confirm: I Placed This Call</span>
                </button>
                <button
                  type="button"
                  disabled={confirmBusyId !== null}
                  onClick={() => handleConfirmPendingCall(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#4A6054] bg-white border border-[#C3D4C8] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Not Placed / Cancel</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Dispatch SOS Form */}
        <form onSubmit={handleDispatch} className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#12261C] mb-1">Severity</label>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as SosSeverity)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
            >
              <option value="critical">Critical Emergency</option>
              <option value="urgent">Urgent Assistance</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#12261C] mb-1">Location</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Bedroom / Kitchen"
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-[#12261C] mb-1">
              Emergency Description
            </label>
            <input
              type="text"
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Feeling dizzy after standing up"
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
            />
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {submitting ? 'Sending...' : 'Send SOS Alert'}
            </button>
          </div>
        </form>

        {/* Honest Dispatch Result Feedback */}
        {lastDispatchResult && (
          <div className="p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCE6DF] text-xs text-[#12261C] space-y-1">
            <p className="font-semibold">
              SOS Alert Saved in Cloud Firestore ({lastDispatchResult.alert.severity.toUpperCase()})
            </p>
            <p className="text-[#4A6054]">
              In-app family/caregiver notifications queued for{' '}
              <span className="font-mono font-semibold text-[#12261C]">
                {lastDispatchResult.notifiedRecipientCount}
              </span>{' '}
              linked recipient(s). External Twilio SMS / SMTP email:{' '}
              {lastDispatchResult.externalSmsSent || lastDispatchResult.externalEmailSent
                ? 'dispatched'
                : 'not sent (paid SMS/email integrations disabled by default)'}
              .
            </p>
            <p className="text-[#4A6054]">
              Emergency phone call status:{' '}
              {lastDispatchResult.alert.callConfirmed
                ? `Confirmed placed to ${lastDispatchResult.alert.calledContactName} (${lastDispatchResult.alert.calledContactPhone}).`
                : 'Not confirmed as completed.'}
            </p>
          </div>
        )}
      </section>

      {/* Status Filter */}
      <div className="flex items-center gap-1 p-1 bg-[#EFF5F1] rounded-lg w-fit">
        {(['all', 'active', 'acknowledged', 'resolved'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize cursor-pointer ${
              statusFilter === st
                ? 'bg-white text-[#12261C] shadow-xs'
                : 'text-[#4A6054] hover:text-[#12261C]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Alert History & Triage List */}
      <div className="bg-white border border-[#DCE6DF] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <AlertTriangle className="w-8 h-8 text-[#667C70] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#12261C]">No SOS alerts in this view</p>
            <p className="text-xs text-[#667C70] mt-1">
              Triggered emergency alerts appear here immediately for real-time response tracking.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#DCE6DF]">
            {filtered.map((alert) => {
              const draft = resolutionDrafts[alert.id] ?? alert.resolutionNotes ?? '';
              const contactForAlert =
                emergencyContacts.find((c) => c.phone === alert.calledContactPhone) ??
                selectedContact;

              return (
                <div key={alert.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span
                          className={`text-xs font-bold uppercase ${
                            alert.status === 'resolved'
                              ? 'text-[#15803D]'
                              : alert.status === 'acknowledged'
                              ? 'text-[#B45309]'
                              : 'text-[#DC2626]'
                          }`}
                        >
                          {alert.status}
                        </span>
                        <span className="text-xs text-[#667C70]">· {alert.severity}</span>
                        <span className="text-xs font-mono text-[#667C70] tabular-nums">
                          · {new Date(alert.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <h4 className="text-base font-semibold text-[#12261C]">{alert.message}</h4>
                      <p className="text-xs text-[#4A6054]">
                        Senior: {alert.seniorName} · Location: {alert.location} · Triggered by{' '}
                        {alert.triggeredByName}
                      </p>

                      {/* Honest Emergency Call Status */}
                      <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                        {alert.callConfirmed ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#15803D]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Call confirmed to {alert.calledContactName || 'Emergency Contact'} (
                            {alert.calledContactPhone})
                            {alert.callConfirmedAt
                              ? ` · ${new Date(alert.callConfirmedAt).toLocaleTimeString()}`
                              : ''}
                          </span>
                        ) : alert.calledContactPhone ? (
                          <>
                            <span className="inline-flex items-center gap-1.5 font-medium text-[#B45309]">
                              <PhoneCall className="w-3.5 h-3.5" />
                              Target contact: {alert.calledContactName || 'Contact'} (
                              {alert.calledContactPhone}) — call not confirmed
                            </span>
                            <button
                              type="button"
                              disabled={confirmBusyId === alert.id}
                              onClick={async () => {
                                setConfirmBusyId(alert.id);
                                try {
                                  await onConfirmSosCall(
                                    alert.id,
                                    alert.calledContactName || 'Emergency Contact',
                                    alert.calledContactPhone || '',
                                    true
                                  );
                                } finally {
                                  setConfirmBusyId(null);
                                }
                              }}
                              className="px-2.5 py-1 text-xs font-semibold text-[#15803D] bg-[#E8F5EC] hover:bg-[#DCFCE7] rounded-md cursor-pointer"
                            >
                              {confirmBusyId === alert.id ? 'Saving...' : 'Confirm Call Was Placed'}
                            </button>
                          </>
                        ) : (
                          <span className="text-[#667C70]">
                            No phone call confirmed for this alert.
                          </span>
                        )}

                        {contactForAlert && alert.status !== 'resolved' && (() => {
                          const alertTelUri = buildTelUri(contactForAlert.phone);
                          if (!alertTelUri) {
                            return (
                              <span className="text-xs text-[#B91C1C]">
                                Saved phone number is invalid for dialing.
                              </span>
                            );
                          }
                          return (
                            <a
                              href={alertTelUri}
                              onClick={() => handleDialerLinkClick(contactForAlert, alert.id)}
                              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 text-xs font-semibold text-[#12261C] bg-[#F6FAF7] border border-[#C3D4C8] hover:bg-[#E8F5EC] rounded-md"
                            >
                              <PhoneCall className="w-3 h-3 text-[#15803D]" />
                              <span>Call {contactForAlert.name}</span>
                            </a>
                          );
                        })()}
                      </div>

                      {alert.responderName && (
                        <p className="text-xs text-[#15803D] pt-0.5">
                          Responder: {alert.responderName}
                          {alert.resolutionNotes ? ` — ${alert.resolutionNotes}` : ''}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteSos(alert.id)}
                      aria-label="Delete SOS record"
                      className="p-2 text-[#4A6054] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg self-start cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {alert.status !== 'resolved' && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-[#DCE6DF]">
                      <input
                        type="text"
                        value={draft}
                        onChange={(e) =>
                          setResolutionDrafts((prev) => ({ ...prev, [alert.id]: e.target.value }))
                        }
                        placeholder="Add response or resolution note (e.g. On my way, vitals stable)"
                        className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#C3D4C8]"
                      />
                      <div className="flex items-center gap-2">
                        {alert.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => onUpdateSos(alert.id, 'acknowledged', draft)}
                            className="px-3 py-2 text-xs font-semibold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] hover:bg-[#FEF3C7] rounded-lg whitespace-nowrap cursor-pointer"
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onUpdateSos(alert.id, 'resolved', draft)}
                          className="px-3 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap cursor-pointer"
                        >
                          Resolve Alert
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

// =============================================================================
// 10. NOTIFICATIONS MODULE
// =============================================================================
interface NotificationsModuleProps {
  notifications: NotificationItem[];
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSendCareNote: (title: string, message: string) => Promise<void>;
}

export const NotificationsModule: React.FC<NotificationsModuleProps> = ({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onSendCareNote,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread' | NotificationCategory>('all');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const filtered = notifications.filter((n) => {
    if (filter === 'all') return true;
    if (filter === 'unread') return !n.isRead;
    return n.category === filter;
  });

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    setSending(true);
    try {
      await onSendCareNote(title.trim(), message.trim());
      setTitle('');
      setMessage('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#12261C]">Notifications</h2>
          <p className="text-sm text-[#4A6054] tabular-nums">
            {unreadCount} unread · Automated alerts for SOS emergencies, medicines, appointments,
            and vitals.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#15803D] bg-white hover:bg-[#E8F5EC] border border-[#C3D4C8] rounded-lg whitespace-nowrap cursor-pointer self-start"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      {/* Send Care Update */}
      <form
        onSubmit={handleSend}
        className="bg-white border border-[#DCE6DF] rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3"
      >
        <div className="md:col-span-4">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Notification title (e.g. Evening check-in)"
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
          />
        </div>
        <div className="md:col-span-6">
          <input
            type="text"
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Message for everyone in the care circle..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
          />
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={sending}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? 'Sending' : 'Send'}</span>
          </button>
        </div>
      </form>

      {/* Filter Bar */}
      <div className="flex items-center gap-1 p-1 bg-[#EFF5F1] rounded-lg overflow-x-auto w-fit max-w-full">
        {(['all', 'unread', 'sos', 'medicine', 'appointment', 'health', 'care_circle'] as const).map(
          (cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize whitespace-nowrap cursor-pointer ${
                filter === cat
                  ? 'bg-white text-[#12261C] shadow-xs'
                  : 'text-[#4A6054] hover:text-[#12261C]'
              }`}
            >
              {cat.replace('_', ' ')}
            </button>
          )
        )}
      </div>

      {/* Notification Feed */}
      <div className="bg-white border border-[#DCE6DF] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <Bell className="w-8 h-8 text-[#667C70] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#12261C]">No notifications to show</p>
            <p className="text-xs text-[#667C70] mt-1">
              Care circle updates, missed dose alerts, and SOS dispatches will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#DCE6DF]">
            {filtered.map((n) => (
              <div
                key={n.id}
                className={`p-5 flex items-start justify-between gap-4 ${
                  n.isRead ? 'bg-white' : 'bg-[#F6FAF7]'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs">
                    <span
                      className={`font-semibold uppercase ${
                        n.category === 'sos' ? 'text-[#DC2626]' : 'text-[#15803D]'
                      }`}
                    >
                      {n.category.replace('_', ' ')}
                    </span>
                    <span className="text-[#667C70] font-mono tabular-nums">
                      · {new Date(n.createdAt).toLocaleString()}
                    </span>
                    {!n.isRead && <span className="font-semibold text-[#12261C]">· Unread</span>}
                  </div>
                  <h4 className="text-sm font-semibold text-[#12261C]">{n.title}</h4>
                  <p className="text-sm text-[#4A6054]">{n.message}</p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.id)}
                      aria-label="Mark as read"
                      className="p-2 text-[#15803D] hover:bg-[#E8F5EC] rounded-lg cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(n.id)}
                    aria-label="Delete notification"
                    className="p-2 text-[#4A6054] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// =============================================================================
// CARE CIRCLE, PROFILE & FIREBASE INTEGRATION SETUP MODULE
// =============================================================================
interface CareCircleAndSetupModuleProps {
  user: UserProfile;
  careTeam: CareTeamMember[];
  linkedSeniors: LinkedSenior[];
  integrationStatus: IntegrationStatus | null;
  firestoreVerified: boolean;
  firestoreLatencyMs: number | null;
  onVerifyFirestore: () => Promise<void>;
  onUpdateProfile: (data: {
    fullName: string;
    phone: string;
    dateOfBirth: string;
    bloodGroup: string;
    medicalSummary: string;
  }) => Promise<void>;
  onLinkSenior: (careCode: string, relationship: string) => Promise<void>;
  onCreateManagedSenior: (payload: {
    fullName: string;
    phone: string;
    dateOfBirth: string;
    bloodGroup: string;
    medicalSummary: string;
    relationship: string;
    includeStarterPlan: boolean;
  }) => Promise<void>;
  onUnlinkMember: (linkId: string) => Promise<void>;
}

export const CareCircleAndSetupModule: React.FC<CareCircleAndSetupModuleProps> = ({
  user,
  careTeam,
  linkedSeniors,
  integrationStatus,
  firestoreVerified,
  firestoreLatencyMs,
  onVerifyFirestore,
  onUpdateProfile,
  onLinkSenior,
  onCreateManagedSenior,
  onUnlinkMember,
}) => {
  const [verifyingDb, setVerifyingDb] = useState(false);
  const [verifyDbError, setVerifyDbError] = useState<string | null>(null);
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone);
  const [dateOfBirth, setDateOfBirth] = useState(user.dateOfBirth);
  const [bloodGroup, setBloodGroup] = useState(user.bloodGroup);
  const [medicalSummary, setMedicalSummary] = useState(user.medicalSummary);
  const [savingProfile, setSavingProfile] = useState(false);

  const [linkCode, setLinkCode] = useState('');
  const [linkRel, setLinkRel] = useState(
    user.role === 'family' ? 'Family Member' : 'Assigned Caregiver'
  );
  const [linking, setLinking] = useState(false);
  const [linkMsg, setLinkMsg] = useState<string | null>(null);

  const [managedName, setManagedName] = useState('');
  const [managedPhone, setManagedPhone] = useState('');
  const [managedBlood, setManagedBlood] = useState('O+');
  const [creatingSenior, setCreatingSenior] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onUpdateProfile({ fullName, phone, dateOfBirth, bloodGroup, medicalSummary });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkMsg(null);
    setLinking(true);
    try {
      await onLinkSenior(linkCode, linkRel);
      setLinkCode('');
      setLinkMsg('Senior linked successfully.');
    } catch (err) {
      setLinkMsg(err instanceof Error ? err.message : 'Unable to link senior.');
    } finally {
      setLinking(false);
    }
  };

  const handleCreateSenior = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingSenior(true);
    try {
      await onCreateManagedSenior({
        fullName: managedName,
        phone: managedPhone,
        dateOfBirth: '',
        bloodGroup: managedBlood,
        medicalSummary: '',
        relationship: linkRel,
        includeStarterPlan: true,
      });
      setManagedName('');
      setManagedPhone('');
    } finally {
      setCreatingSenior(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#12261C]">
          Care Circle, Profile & Integrations
        </h2>
        <p className="text-sm text-[#4A6054]">
          Manage your profile, authorized care circle links, and Firebase / external integration
          setup.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Account Profile Editor */}
        <section className="lg:col-span-6 bg-white border border-[#DCE6DF] rounded-xl p-6">
          <h3 className="font-display text-base font-bold text-[#12261C] mb-4">Your Profile</h3>
          <form onSubmit={handleSaveProfile} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#12261C] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">
                  Blood Group
                </label>
                <input
                  type="text"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  placeholder="O+"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#12261C] mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#12261C] mb-1">
                Medical Summary / Notes
              </label>
              <textarea
                rows={2}
                value={medicalSummary}
                onChange={(e) => setMedicalSummary(e.target.value)}
                placeholder="Chronic conditions, physician info, or mobility notes"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
            >
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </section>

        {/* Care Circle Linking */}
        <section className="lg:col-span-6 bg-white border border-[#DCE6DF] rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#15803D]" />
            <h3 className="font-display text-base font-bold text-[#12261C]">
              {user.role === 'elderly' ? 'Authorized Care Team' : 'Linked Seniors'}
            </h3>
          </div>

          {user.role === 'elderly' ? (
            <>
              <div className="p-4 rounded-lg bg-[#F6FAF7] border border-[#DCE6DF]">
                <p className="text-xs text-[#667C70]">Share this Care Code with Family or Caregivers:</p>
                <p className="font-mono text-xl font-bold text-[#12261C] mt-1">{user.careCode}</p>
              </div>
              {careTeam.length === 0 ? (
                <p className="text-sm text-[#667C70]">
                  No family members or caregivers linked yet. Share your Care Code above when they
                  register.
                </p>
              ) : (
                <div className="divide-y divide-[#DCE6DF]">
                  {careTeam.map((m) => (
                    <div key={m.linkId} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#12261C]">{m.fullName}</p>
                        <p className="text-xs text-[#667C70]">
                          {m.relationship} · {m.role} · {m.email}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUnlinkMember(m.linkId)}
                        className="text-xs font-semibold text-[#DC2626] hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="divide-y divide-[#DCE6DF]">
                {linkedSeniors.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-semibold text-[#12261C]">{s.fullName}</p>
                      <p className="text-xs text-[#667C70] font-mono">
                        {s.careCode} · {s.relationship}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleLink} className="pt-4 border-t border-[#DCE6DF] space-y-3">
                <p className="text-xs font-semibold text-[#12261C] flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-[#15803D]" />
                  Link Another Senior by Care Code
                </p>
                {linkMsg && <p className="text-xs text-[#15803D]">{linkMsg}</p>}
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={linkCode}
                    onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
                    placeholder="SWG-4829"
                    className="px-3 py-2 text-sm font-mono uppercase rounded-lg border border-[#C3D4C8]"
                  />
                  <input
                    type="text"
                    required
                    value={linkRel}
                    onChange={(e) => setLinkRel(e.target.value)}
                    placeholder="Relationship"
                    className="px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={linking}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  {linking ? 'Linking...' : 'Link Senior'}
                </button>
              </form>

              <form onSubmit={handleCreateSenior} className="pt-4 border-t border-[#DCE6DF] space-y-3">
                <p className="text-xs font-semibold text-[#12261C]">
                  Or Register a New Managed Senior Profile
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={managedName}
                    onChange={(e) => setManagedName(e.target.value)}
                    placeholder="Senior Name"
                    className="px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                  <input
                    type="tel"
                    value={managedPhone}
                    onChange={(e) => setManagedPhone(e.target.value)}
                    placeholder="Phone"
                    className="px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                  <input
                    type="text"
                    value={managedBlood}
                    onChange={(e) => setManagedBlood(e.target.value)}
                    placeholder="Blood Group"
                    className="px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingSenior}
                  className="px-4 py-2 text-xs font-semibold text-[#15803D] bg-[#F6FAF7] hover:bg-[#E8F5EC] border border-[#C3D4C8] rounded-lg cursor-pointer"
                >
                  {creatingSenior ? 'Registering...' : 'Register Managed Senior'}
                </button>
              </form>
            </>
          )}
        </section>
      </div>

      {/* Integration & Configuration Checklist */}
      <section className="bg-white border border-[#DCE6DF] rounded-xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <Database className="w-5 h-5 text-[#15803D]" />
          <h3 className="font-display text-base font-bold text-[#12261C]">
            Database, Firebase & External Integration Configuration
          </h3>
        </div>

        <div className="divide-y divide-[#DCE6DF] text-sm">
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-[#12261C]">Firebase Authentication &amp; Cloud Firestore</p>
              <p className="text-xs text-[#667C70]">
                Project{' '}
                <code className="font-mono">
                  {integrationStatus?.firebaseProjectId || 'elderly-care-system-5f22c'}
                </code>{' '}
                using deployed <code className="font-mono">firestore.rules</code> across all 9
                collections. Compatible with your future Android app on the same Firebase project.
                {firestoreLatencyMs !== null && (
                  <span className="ml-1 font-mono text-[#15803D]">
                    (Round-trip verified in {firestoreLatencyMs} ms)
                  </span>
                )}
              </p>
              {verifyDbError && <p className="text-xs text-[#DC2626] mt-1">{verifyDbError}</p>}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={verifyingDb}
                onClick={async () => {
                  setVerifyDbError(null);
                  setVerifyingDb(true);
                  try {
                    await onVerifyFirestore();
                  } catch (err) {
                    setVerifyDbError(
                      err instanceof Error ? err.message : 'Firestore write/read check failed.'
                    );
                  } finally {
                    setVerifyingDb(false);
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold text-[#15803D] bg-[#F6FAF7] hover:bg-[#E8F5EC] border border-[#C3D4C8] rounded-lg whitespace-nowrap cursor-pointer"
              >
                {verifyingDb ? 'Testing...' : 'Test Save & Read'}
              </button>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                  firestoreVerified ? 'text-[#15803D]' : 'text-[#B45309]'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                {firestoreVerified ? 'Connected & Verified' : 'Awaiting Live Verification'}
              </span>
            </div>
          </div>

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-[#12261C]">Express.js Protected Backend API</p>
              <p className="text-xs text-[#667C70]">
                Verifies Firebase ID tokens on every route and enforces Firestore security rules
                with Zod schema validation. SQLite has been removed.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] shrink-0">
              <ShieldCheck className="w-4 h-4" />
              Active &amp; Token-Verified
            </span>
          </div>

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-[#12261C]">Optional External SMS &amp; Email Dispatch</p>
              <p className="text-xs text-[#667C70]">
                In-app SOS &amp; care notifications work via Cloud Firestore (free tier). Twilio SMS
                and SMTP email are optional and disabled by default so paid integrations remain off.
              </p>
            </div>
            <span
              className={`text-xs font-semibold shrink-0 ${
                integrationStatus?.paidIntegrationsEnabled &&
                (integrationStatus?.smsAlertsConfigured || integrationStatus?.emailAlertsConfigured)
                  ? 'text-[#15803D]'
                  : 'text-[#4A6054]'
              }`}
            >
              {integrationStatus?.paidIntegrationsEnabled &&
              (integrationStatus?.smsAlertsConfigured || integrationStatus?.emailAlertsConfigured)
                ? 'Configured'
                : 'Disabled (Optional)'}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
