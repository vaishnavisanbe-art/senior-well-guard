import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { CheckCircle2, PhoneCall, X } from 'lucide-react';
import { firebaseAuth } from './lib/firebase';
import { healthcareApi } from './lib/api';
import { useAppointmentReminderEngine } from './lib/appointmentReminders';
import { buildTelUri, sanitizePhoneForTel } from './lib/telDialer';
import { LandingAndAuth } from './components/LandingAndAuth';
import { OfflineIndicator } from './components/PWAComponents';
import { DashboardShell, type NavSection } from './components/DashboardShell';
import { RoleDashboards } from './components/RoleDashboards';
import {
  AppointmentsModule,
  EmergencyContactsModule,
  HealthRecordsModule,
  MedicinesModule,
} from './components/FeatureModules';
import {
  CareCircleAndSetupModule,
  NotificationsModule,
  SosAlertsModule,
} from './components/SafetyAndSystemModules';
import type {
  AppointmentStatus,
  CareTeamMember,
  DashboardBundle,
  IntegrationStatus,
  LinkedSenior,
  MedicineStatus,
  SosDispatchResult,
  SosSeverity,
  SosStatus,
  UserProfile,
} from './types/healthcare';

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [pendingOnboardingUser, setPendingOnboardingUser] = useState<{
    suggestedName: string;
    suggestedEmail: string;
  } | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [linkedSeniors, setLinkedSeniors] = useState<LinkedSenior[]>([]);
  const [careTeam, setCareTeam] = useState<CareTeamMember[]>([]);
  const [selectedSeniorId, setSelectedSeniorId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<DashboardBundle | null>(null);
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);
  const [firestoreVerified, setFirestoreVerified] = useState(false);
  const [firestoreVerifiedLatencyMs, setFirestoreVerifiedLatencyMs] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  // Quick SOS Modal from top bar
  const [quickSosOpen, setQuickSosOpen] = useState(false);
  const [quickSosMsg, setQuickSosMsg] = useState('Need immediate assistance');
  const [quickSosLoc, setQuickSosLoc] = useState('Home Residence');
  const [quickSosSev, setQuickSosSev] = useState<SosSeverity>('critical');
  const [quickSosContactId, setQuickSosContactId] = useState('');
  const [quickDialedPhone, setQuickDialedPhone] = useState<{ name: string; phone: string } | null>(
    null
  );
  const [quickCallConfirmed, setQuickCallConfirmed] = useState(false);
  const [quickSosBusy, setQuickSosBusy] = useState(false);

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  useAppointmentReminderEngine(bundle?.appointments ?? [], ({ appointment, delivery }) => {
    const mins = appointment.reminderMinutesBefore ?? 30;
    const timing = mins === 0 ? 'starting now' : `in ${mins} min`;
    showToast(
      `Reminder: ${appointment.title} (${appointment.doctorName}, ${timing}) — ${delivery.detail}`,
      delivery.dispatched ? 'success' : 'error'
    );
  });

  useEffect(() => {
    healthcareApi
      .getIntegrationStatus()
      .then(setIntegrationStatus)
      .catch(() => {});
  }, []);

  const loadWorkspace = useCallback(
    async (currentUser: UserProfile, preferredSeniorId?: string | null) => {
      setRefreshing(true);
      try {
        const circle = await healthcareApi.getCareCircle();
        setLinkedSeniors(circle.linkedSeniors);
        setCareTeam(circle.careTeam);

        const targetSeniorId =
          currentUser.role === 'elderly'
            ? currentUser.id
            : preferredSeniorId && circle.linkedSeniors.some((s) => s.id === preferredSeniorId)
            ? preferredSeniorId
            : circle.linkedSeniors[0]?.id ?? null;

        setSelectedSeniorId(targetSeniorId);

        if (targetSeniorId) {
          const data = await healthcareApi.getDashboard(targetSeniorId);
          setBundle(data);
          setCareTeam(data.careTeam);
          setFirestoreVerified(true);
        } else {
          setBundle(null);
          // Care circle query succeeded directly from Cloud Firestore
          setFirestoreVerified(true);
        }
      } catch (err) {
        setFirestoreVerified(false);
        showToast(err instanceof Error ? err.message : 'Failed to load workspace data', 'error');
      } finally {
        setRefreshing(false);
      }
    },
    [showToast]
  );

  // Sync Firebase Authentication session automatically
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setPendingOnboardingUser(null);
        setBundle(null);
        setLinkedSeniors([]);
        setSelectedSeniorId(null);
        setFirestoreVerified(false);
        setFirestoreVerifiedLatencyMs(null);
        setAuthReady(true);
        return;
      }

      try {
        const me = await healthcareApi.getCurrentProfile();
        if (me.user && !me.needsOnboarding) {
          setPendingOnboardingUser(null);
          setUser(me.user);
          await loadWorkspace(me.user, null);
        } else {
          setUser(null);
          setFirestoreVerified(false);
          setPendingOnboardingUser({
            suggestedName: fbUser.displayName || '',
            suggestedEmail: fbUser.email || '',
          });
        }
      } catch {
        setUser(null);
        setFirestoreVerified(false);
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, [loadWorkspace]);

  const handleAuthenticated = async (authenticatedUser: UserProfile) => {
    setPendingOnboardingUser(null);
    setUser(authenticatedUser);
    setActiveSection('dashboard');
    await loadWorkspace(authenticatedUser, null);
  };

  const handleSelectSenior = async (seniorId: string) => {
    if (!user) return;
    setSelectedSeniorId(seniorId);
    await loadWorkspace(user, seniorId);
  };

  const refreshCurrent = async () => {
    if (!user) return;
    await loadWorkspace(user, selectedSeniorId);
  };

  const handleLogout = async () => {
    await healthcareApi.logout();
    setUser(null);
    setPendingOnboardingUser(null);
    setBundle(null);
    setLinkedSeniors([]);
    setSelectedSeniorId(null);
    setFirestoreVerified(false);
    setFirestoreVerifiedLatencyMs(null);
  };

  const runAction = async (fn: () => Promise<void>, successMessage?: string) => {
    try {
      await fn();
      await refreshCurrent();
      if (successMessage) showToast(successMessage, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operation failed', 'error');
      throw err;
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6FAF7] flex items-center justify-center p-6">
        <p className="text-sm font-medium text-[#4A6054]">Connecting to Senior Well Guard...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LandingAndAuth
          onAuthenticated={handleAuthenticated}
          integrationStatus={integrationStatus}
          pendingOnboardingUser={pendingOnboardingUser}
          onCancelPendingOnboarding={handleLogout}
        />
        <OfflineIndicator />
      </>
    );
  }

  const activeSenior = bundle?.senior ?? null;
  const activeSosCount =
    bundle?.sosAlerts.filter((a) => a.status !== 'resolved').length ?? 0;
  const unreadNotifCount =
    bundle?.notifications.filter((n) => !n.isRead).length ?? 0;

  const handleTriggerSos = async (payload: {
    severity: SosSeverity;
    message: string;
    location: string;
    calledContactName?: string | null;
    calledContactPhone?: string | null;
    callConfirmed?: boolean;
  }): Promise<SosDispatchResult | void> => {
    if (!selectedSeniorId || !activeSenior) return;
    let dispatchResult: SosDispatchResult | undefined;
    try {
      dispatchResult = await healthcareApi.triggerSosAlert({
        seniorId: selectedSeniorId,
        ...payload,
      });
      await refreshCurrent();
      showToast(
        `SOS saved · In-app alerts queued for ${dispatchResult.notifiedRecipientCount} care circle recipient(s)` +
          (dispatchResult.alert.callConfirmed ? ' · Call confirmed' : ''),
        'success'
      );
      return dispatchResult;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to dispatch SOS alert', 'error');
      throw err;
    }
  };

  const handleConfirmSosCall = async (
    id: string,
    calledContactName: string,
    calledContactPhone: string,
    callConfirmed: boolean
  ) => {
    await runAction(
      () =>
        healthcareApi
          .confirmSosCall(id, calledContactName, calledContactPhone, callConfirmed)
          .then(() => undefined),
      callConfirmed
        ? `Emergency call confirmed to ${calledContactName}`
        : 'Call marked as not placed'
    );
  };

  const emergencyContacts = bundle?.emergencyContacts ?? [];
  const quickPrimaryContact =
    emergencyContacts.find((c) => c.id === quickSosContactId) ??
    emergencyContacts.find((c) => c.isPrimary) ??
    emergencyContacts[0] ??
    null;
  const quickPrimaryPhone = quickPrimaryContact
    ? sanitizePhoneForTel(quickPrimaryContact.phone)
    : null;
  const quickPrimaryTelUri = quickPrimaryContact ? buildTelUri(quickPrimaryContact.phone) : null;

  const handleQuickSosSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickSosBusy(true);
    try {
      await handleTriggerSos({
        severity: quickSosSev,
        message: quickSosMsg,
        location: quickSosLoc,
        calledContactName: quickDialedPhone?.name ?? quickPrimaryContact?.name ?? null,
        calledContactPhone: quickDialedPhone?.phone ?? quickPrimaryContact?.phone ?? null,
        callConfirmed: quickCallConfirmed,
      });
      setQuickSosOpen(false);
      setQuickDialedPhone(null);
      setQuickCallConfirmed(false);
      setActiveSection('sos');
    } finally {
      setQuickSosBusy(false);
    }
  };

  return (
    <>
      <DashboardShell
        user={user}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        linkedSeniors={linkedSeniors}
        selectedSeniorId={selectedSeniorId}
        onSelectSenior={handleSelectSenior}
        activeSenior={activeSenior}
        activeSosCount={activeSosCount}
        unreadNotifCount={unreadNotifCount}
        refreshing={refreshing}
        onRefresh={refreshCurrent}
        onQuickSos={() => setQuickSosOpen(true)}
        onLogout={handleLogout}
      >
        {toast && (
          <div
            role="status"
            className={`mb-5 px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
              toast.tone === 'error'
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                : 'bg-[#E8F5EC] border-[#BBF7D0] text-[#166534]'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeSection === 'dashboard' && (
          <RoleDashboards
            user={user}
            bundle={bundle}
            linkedSeniors={linkedSeniors}
            selectedSeniorId={selectedSeniorId}
            onSelectSenior={handleSelectSenior}
            onNavigate={setActiveSection}
            onMedicineStatusChange={(id, status: MedicineStatus) =>
              runAction(
                () => healthcareApi.setMedicineStatus(id, status).then(() => undefined),
                `Medicine marked as ${status}`
              )
            }
            onTriggerSos={handleTriggerSos}
            onConfirmSosCall={handleConfirmSosCall}
            onUpdateSos={(id, status: SosStatus, notes: string) =>
              runAction(
                () => healthcareApi.updateSosAlert(id, status, notes).then(() => undefined),
                `SOS alert marked ${status}`
              )
            }
            onSendCareNote={(title, message) =>
              runAction(async () => {
                if (!selectedSeniorId) return;
                await healthcareApi.sendCareNote(selectedSeniorId, title, message);
              }, 'Care circle notification sent')
            }
            onLinkSenior={(code, rel) =>
              runAction(async () => {
                const senior = await healthcareApi.linkSeniorByCode(code, rel);
                setSelectedSeniorId(senior.id);
              }, 'Senior linked to your care circle')
            }
            onCreateManagedSenior={(payload) =>
              runAction(async () => {
                const senior = await healthcareApi.createManagedSenior(payload);
                setSelectedSeniorId(senior.id);
              }, 'Managed senior profile created')
            }
          />
        )}

        {activeSection === 'medicines' && selectedSeniorId && bundle && (
          <MedicinesModule
            seniorId={selectedSeniorId}
            medicines={bundle.medicines}
            onCreate={(data) =>
              runAction(
                () => healthcareApi.createMedicine(data).then(() => undefined),
                'Medicine scheduled'
              )
            }
            onUpdate={(id, data) =>
              runAction(
                () => healthcareApi.updateMedicine(id, data).then(() => undefined),
                'Medicine updated'
              )
            }
            onSetStatus={(id, status) =>
              runAction(
                () => healthcareApi.setMedicineStatus(id, status).then(() => undefined),
                `Marked as ${status}`
              )
            }
            onDelete={(id) =>
              runAction(() => healthcareApi.deleteMedicine(id), 'Medicine deleted')
            }
          />
        )}

        {activeSection === 'appointments' && selectedSeniorId && bundle && (
          <AppointmentsModule
            seniorId={selectedSeniorId}
            appointments={bundle.appointments}
            onCreate={(data) =>
              runAction(
                () => healthcareApi.createAppointment(data).then(() => undefined),
                'Appointment booked'
              )
            }
            onUpdate={(id, data) =>
              runAction(
                () => healthcareApi.updateAppointment(id, data).then(() => undefined),
                'Appointment updated'
              )
            }
            onSetStatus={(id, status: AppointmentStatus) =>
              runAction(
                () => healthcareApi.setAppointmentStatus(id, status).then(() => undefined),
                `Appointment marked ${status}`
              )
            }
            onDelete={(id) =>
              runAction(() => healthcareApi.deleteAppointment(id), 'Appointment deleted')
            }
          />
        )}

        {activeSection === 'records' && selectedSeniorId && bundle && (
          <HealthRecordsModule
            seniorId={selectedSeniorId}
            records={bundle.healthRecords}
            onCreate={(data) =>
              runAction(
                () => healthcareApi.createHealthRecord(data).then(() => undefined),
                'Health record saved'
              )
            }
            onUpdate={(id, data) =>
              runAction(
                () => healthcareApi.updateHealthRecord(id, data).then(() => undefined),
                'Health record updated'
              )
            }
            onDelete={(id) =>
              runAction(() => healthcareApi.deleteHealthRecord(id), 'Health record deleted')
            }
          />
        )}

        {activeSection === 'contacts' && selectedSeniorId && bundle && (
          <EmergencyContactsModule
            seniorId={selectedSeniorId}
            contacts={bundle.emergencyContacts}
            onCreate={(data) =>
              runAction(
                () => healthcareApi.createEmergencyContact(data).then(() => undefined),
                'Emergency contact added'
              )
            }
            onUpdate={(id, data) =>
              runAction(
                () => healthcareApi.updateEmergencyContact(id, data).then(() => undefined),
                'Emergency contact updated'
              )
            }
            onDelete={(id) =>
              runAction(() => healthcareApi.deleteEmergencyContact(id), 'Emergency contact deleted')
            }
          />
        )}

        {activeSection === 'sos' && selectedSeniorId && bundle && (
          <SosAlertsModule
            seniorId={selectedSeniorId}
            alerts={bundle.sosAlerts}
            emergencyContacts={bundle.emergencyContacts}
            onAddEmergencyContact={(data) =>
              runAction(
                () => healthcareApi.createEmergencyContact(data).then(() => undefined),
                'Emergency contact saved'
              )
            }
            onTriggerSos={handleTriggerSos}
            onConfirmSosCall={handleConfirmSosCall}
            onUpdateSos={(id, status, notes) =>
              runAction(
                () => healthcareApi.updateSosAlert(id, status, notes).then(() => undefined),
                `SOS alert updated (${status})`
              )
            }
            onDeleteSos={(id) =>
              runAction(() => healthcareApi.deleteSosAlert(id), 'SOS record removed')
            }
          />
        )}

        {activeSection === 'notifications' && selectedSeniorId && bundle && (
          <NotificationsModule
            notifications={bundle.notifications}
            onMarkRead={(id) => runAction(() => healthcareApi.markNotificationRead(id))}
            onMarkAllRead={() =>
              runAction(
                () => healthcareApi.markAllNotificationsRead(),
                'All notifications marked read'
              )
            }
            onDelete={(id) =>
              runAction(() => healthcareApi.deleteNotification(id), 'Notification deleted')
            }
            onSendCareNote={(title, message) =>
              runAction(
                () => healthcareApi.sendCareNote(selectedSeniorId, title, message),
                'Notification sent to care circle'
              )
            }
          />
        )}

        {activeSection === 'care_circle' && (
          <CareCircleAndSetupModule
            user={user}
            careTeam={careTeam}
            linkedSeniors={linkedSeniors}
            integrationStatus={integrationStatus}
            firestoreVerified={firestoreVerified}
            firestoreLatencyMs={firestoreVerifiedLatencyMs}
            onVerifyFirestore={async () => {
              const res = await healthcareApi.verifyFirestoreRoundTrip();
              setFirestoreVerified(res.verified);
              setFirestoreVerifiedLatencyMs(res.latencyMs);
              showToast(`Cloud Firestore write & read verified (${res.latencyMs} ms)`, 'success');
            }}
            onUpdateProfile={(data) =>
              runAction(async () => {
                const updated = await healthcareApi.updateProfile(data);
                setUser(updated);
              }, 'Profile updated')
            }
            onLinkSenior={(code, rel) =>
              runAction(async () => {
                const senior = await healthcareApi.linkSeniorByCode(code, rel);
                setSelectedSeniorId(senior.id);
              }, 'Senior linked')
            }
            onCreateManagedSenior={(payload) =>
              runAction(async () => {
                const senior = await healthcareApi.createManagedSenior(payload);
                setSelectedSeniorId(senior.id);
              }, 'Managed senior created')
            }
            onUnlinkMember={(linkId) =>
              runAction(() => healthcareApi.unlinkCareMember(linkId), 'Care circle link removed')
            }
          />
        )}

        {/* Fallback notice if Family/Caregiver clicks a module before linking a senior */}
        {!selectedSeniorId &&
          activeSection !== 'dashboard' &&
          activeSection !== 'care_circle' && (
            <div className="bg-white border border-[#DCE6DF] rounded-xl p-8 text-center">
              <p className="text-base font-semibold text-[#12261C]">
                Link or register a senior profile first
              </p>
              <p className="text-sm text-[#4A6054] mt-1">
                Connect a senior using their Care Code to view and manage records in this module.
              </p>
              <button
                type="button"
                onClick={() => setActiveSection('dashboard')}
                className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-[#15803D] rounded-lg cursor-pointer"
              >
                Go to Onboarding
              </button>
            </div>
          )}
      </DashboardShell>

      {/* Quick SOS Modal triggered from workspace top header */}
      {quickSosOpen && activeSenior && (
        <div
          className="fixed inset-0 z-50 bg-[#12261C]/60 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#FECACA] rounded-2xl w-full max-w-md p-6 my-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-lg font-bold text-[#DC2626]">
                Emergency SOS &amp; Dialer
              </h3>
              <button
                type="button"
                onClick={() => {
                  setQuickSosOpen(false);
                  setQuickDialedPhone(null);
                  setQuickCallConfirmed(false);
                }}
                aria-label="Close SOS modal"
                className="p-1.5 rounded-lg text-[#4A6054] hover:bg-[#EFF5F1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#4A6054] mb-4">
              Sending an SOS alert for <strong>{activeSenior.fullName}</strong> saves to Firebase
              Cloud Firestore and notifies linked care-circle members—it does{' '}
              <strong>not</strong> place a phone call. Use the Call button below to open your phone
              dialer.
            </p>

            {/* Quick Phone Dialer using saved profile contact */}
            {emergencyContacts.length > 0 && quickPrimaryContact ? (
              <div className="mb-4 p-3 rounded-xl bg-[#FEF2F2]/60 border border-[#FECACA] space-y-2">
                <label className="block text-xs font-semibold text-[#12261C]">
                  Emergency Contact Dialer (Saved Number)
                </label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <select
                    value={quickPrimaryContact.id}
                    onChange={(e) => {
                      setQuickSosContactId(e.target.value);
                      setQuickDialedPhone(null);
                      setQuickCallConfirmed(false);
                    }}
                    className="flex-1 min-w-0 min-h-[44px] px-2.5 py-2 text-xs rounded-lg border border-[#C3D4C8] bg-white"
                  >
                    {emergencyContacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                  {quickPrimaryTelUri && quickPrimaryPhone ? (
                    <a
                      href={quickPrimaryTelUri}
                      onClick={() => {
                        setQuickDialedPhone({
                          name: quickPrimaryContact.name,
                          phone: quickPrimaryPhone,
                        });
                        setQuickCallConfirmed(false);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-bold text-[#12261C] bg-white hover:bg-[#EFF5F1] border border-[#C3D4C8] rounded-lg whitespace-nowrap"
                    >
                      <PhoneCall className="w-3.5 h-3.5 text-[#15803D]" />
                      <span>Call Now</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center justify-center min-h-[44px] px-3 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg whitespace-nowrap">
                      Invalid number
                    </span>
                  )}
                </div>

                {quickDialedPhone && (
                  <label className="flex items-start gap-2 pt-1 text-xs text-[#12261C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quickCallConfirmed}
                      onChange={(e) => setQuickCallConfirmed(e.target.checked)}
                      className="mt-0.5 accent-[#15803D] w-4 h-4"
                    />
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      <span>
                        I confirm I actually placed the call to {quickDialedPhone.name} (
                        {quickDialedPhone.phone})
                      </span>
                    </span>
                  </label>
                )}
              </div>
            ) : (
              <div className="mb-4 p-3 rounded-xl bg-[#FEF2F2]/60 border border-[#FECACA] text-xs text-[#B91C1C]">
                No emergency phone number is saved in this profile yet. Save a real number in
                Emergency Contacts to enable direct phone calling.
              </div>
            )}

            <form onSubmit={handleQuickSosSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">Severity</label>
                <select
                  value={quickSosSev}
                  onChange={(e) => setQuickSosSev(e.target.value as SosSeverity)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                >
                  <option value="critical">Critical Emergency</option>
                  <option value="urgent">Urgent Assistance</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">Message</label>
                <input
                  type="text"
                  required
                  value={quickSosMsg}
                  onChange={(e) => setQuickSosMsg(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">Location</label>
                <input
                  type="text"
                  value={quickSosLoc}
                  onChange={(e) => setQuickSosLoc(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setQuickSosOpen(false);
                    setQuickDialedPhone(null);
                    setQuickCallConfirmed(false);
                  }}
                  className="px-4 py-2 text-sm font-medium text-[#4A6054] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickSosBusy}
                  className="px-4 py-2 text-sm font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg cursor-pointer"
                >
                  {quickSosBusy ? 'Dispatching...' : 'Send SOS Alert'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <OfflineIndicator />
    </>
  );
}

export default App;
