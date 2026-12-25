import React, { useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  Calendar,
  Download,
  Edit3,
  HeartPulse,
  MapPin,
  PhoneCall,
  Pill,
  Plus,
  Search,
  Smartphone,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  downloadAppointmentIcsReminder,
  getBrowserTimeZone,
  getNotificationPermissionState,
  getReminderTriggerMs,
  requestBrowserNotificationPermission,
  sendVerifiedBrowserNotification,
  type BrowserNotificationPermission,
  type NotificationDeliveryCheck,
} from '../lib/appointmentReminders';
import { buildTelUri } from '../lib/telDialer';
import { VitalsTrendChart } from './VitalsTrendChart';
import type {
  Appointment,
  AppointmentStatus,
  EmergencyContact,
  HealthRecord,
  HealthRecordType,
  Medicine,
  MedicineStatus,
  MedicineTimeOfDay,
} from '../types/healthcare';

// =============================================================================
// 5. MEDICINE SCHEDULING MODULE (Add, View, Edit, Delete, Status)
// =============================================================================
interface MedicinesModuleProps {
  seniorId: string;
  medicines: Medicine[];
  onCreate: (data: Omit<Medicine, 'id' | 'lastTakenAt' | 'createdBy' | 'updatedAt'>) => Promise<void>;
  onUpdate: (
    id: string,
    data: Omit<Medicine, 'id' | 'lastTakenAt' | 'createdBy' | 'updatedAt'>
  ) => Promise<void>;
  onSetStatus: (id: string, status: MedicineStatus) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const MedicinesModule: React.FC<MedicinesModuleProps> = ({
  seniorId,
  medicines,
  onCreate,
  onUpdate,
  onSetStatus,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [timeFilter, setTimeFilter] = useState<'all' | MedicineTimeOfDay>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Medicine | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [frequency, setFrequency] = useState('Once daily');
  const [scheduleTime, setScheduleTime] = useState('08:00');
  const [timeOfDay, setTimeOfDay] = useState<MedicineTimeOfDay>('morning');
  const [instructions, setInstructions] = useState('');
  const [prescribedBy, setPrescribedBy] = useState('');
  const [status, setStatus] = useState<MedicineStatus>('pending');

  const openAdd = () => {
    setEditing(null);
    setName('');
    setDosage('');
    setFrequency('Once daily');
    setScheduleTime('08:00');
    setTimeOfDay('morning');
    setInstructions('');
    setPrescribedBy('');
    setStatus('pending');
    setModalOpen(true);
  };

  const openEdit = (med: Medicine) => {
    setEditing(med);
    setName(med.name);
    setDosage(med.dosage);
    setFrequency(med.frequency);
    setScheduleTime(med.scheduleTime);
    setTimeOfDay(med.timeOfDay);
    setInstructions(med.instructions);
    setPrescribedBy(med.prescribedBy);
    setStatus(med.status);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        seniorId,
        name,
        dosage,
        frequency,
        scheduleTime,
        timeOfDay,
        instructions,
        prescribedBy,
        status,
      };
      if (editing) {
        await onUpdate(editing.id, payload);
      } else {
        await onCreate(payload);
      }
      setModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const filtered = medicines.filter((m) => {
    const matchesTime = timeFilter === 'all' || m.timeOfDay === timeFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.prescribedBy.toLowerCase().includes(q) ||
      m.instructions.toLowerCase().includes(q);
    return matchesTime && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#12261C]">Medicine Schedule</h2>
          <p className="text-sm text-[#4A6054]">
            Add, edit, mark taken/missed, or remove daily medications.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Add Medicine</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#EFF5F1] rounded-lg overflow-x-auto">
          {(['all', 'morning', 'afternoon', 'evening', 'night'] as const).map((slot) => (
            <button
              key={slot}
              type="button"
              onClick={() => setTimeFilter(slot)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize whitespace-nowrap transition-colors cursor-pointer ${
                timeFilter === slot
                  ? 'bg-white text-[#12261C] shadow-xs'
                  : 'text-[#4A6054] hover:text-[#12261C]'
              }`}
            >
              {slot}
            </button>
          ))}
        </div>

        <div className="relative md:w-72">
          <Search className="w-4 h-4 text-[#667C70] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search medicine or doctor..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#C3D4C8] bg-white"
          />
        </div>
      </div>

      {/* Medicine Table / List */}
      <div className="bg-white border border-[#DCE6DF] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <Pill className="w-8 h-8 text-[#667C70] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#12261C]">No matching medicines</p>
            <p className="text-xs text-[#667C70] mt-1">
              Add a scheduled medicine or clear your active filter.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#DCE6DF]">
            {filtered.map((med) => (
              <div
                key={med.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#F6FAF7]/60 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <h3 className="text-base font-semibold text-[#12261C]">{med.name}</h3>
                    <span className="text-sm text-[#4A6054]">· {med.dosage}</span>
                    <span className="text-xs font-mono text-[#15803D] tabular-nums">
                      · {med.scheduleTime} ({med.timeOfDay})
                    </span>
                  </div>
                  <p className="text-xs text-[#667C70]">
                    {med.frequency}
                    {med.prescribedBy ? ` · Prescribed by ${med.prescribedBy}` : ''}
                  </p>
                  {med.instructions && (
                    <p className="text-sm text-[#4A6054]">{med.instructions}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 p-1 bg-[#EFF5F1] rounded-lg">
                    {(['taken', 'pending', 'missed'] as MedicineStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onSetStatus(med.id, st)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md capitalize cursor-pointer ${
                          med.status === st
                            ? st === 'taken'
                              ? 'bg-[#15803D] text-white'
                              : st === 'missed'
                              ? 'bg-[#DC2626] text-white'
                              : 'bg-white text-[#12261C] shadow-xs'
                            : 'text-[#4A6054] hover:text-[#12261C]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => openEdit(med)}
                    aria-label={`Edit ${med.name}`}
                    className="p-2 text-[#4A6054] hover:text-[#12261C] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(med.id)}
                    aria-label={`Delete ${med.name}`}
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

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#12261C]/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#DCE6DF] rounded-2xl w-full max-w-lg p-6 my-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#12261C]">
                {editing ? 'Edit Medicine' : 'Schedule New Medicine'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#4A6054] hover:bg-[#EFF5F1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Medicine Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Lisinopril"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">Dosage</label>
                  <input
                    type="text"
                    required
                    value={dosage}
                    onChange={(e) => setDosage(e.target.value)}
                    placeholder="e.g. 10 mg tablet"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">Time</label>
                  <input
                    type="time"
                    required
                    value={scheduleTime}
                    onChange={(e) => setScheduleTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Time of Day
                  </label>
                  <select
                    value={timeOfDay}
                    onChange={(e) => setTimeOfDay(e.target.value as MedicineTimeOfDay)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  >
                    <option value="morning">Morning</option>
                    <option value="afternoon">Afternoon</option>
                    <option value="evening">Evening</option>
                    <option value="night">Night</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Frequency
                  </label>
                  <input
                    type="text"
                    required
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value)}
                    placeholder="Once daily"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">
                  Prescribed By
                </label>
                <input
                  type="text"
                  value={prescribedBy}
                  onChange={(e) => setPrescribedBy(e.target.value)}
                  placeholder="Dr. Priya Nair"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">
                  Instructions
                </label>
                <textarea
                  rows={2}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Take with food and water"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#4A6054] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Medicine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// =============================================================================
// 6. APPOINTMENT MANAGEMENT MODULE (Add, View, Edit, Delete, Reminders, Status)
// =============================================================================
interface AppointmentsModuleProps {
  seniorId: string;
  appointments: Appointment[];
  onCreate: (data: Omit<Appointment, 'id' | 'createdBy' | 'updatedAt'>) => Promise<void>;
  onUpdate: (id: string, data: Omit<Appointment, 'id' | 'createdBy' | 'updatedAt'>) => Promise<void>;
  onSetStatus: (id: string, status: AppointmentStatus) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

const REMINDER_LEAD_OPTIONS = [
  { value: 0, label: 'At appointment time' },
  { value: 15, label: '15 minutes before' },
  { value: 30, label: '30 minutes before' },
  { value: 60, label: '1 hour before' },
  { value: 120, label: '2 hours before' },
  { value: 1440, label: '1 day (24 hours) before' },
];

export const AppointmentsModule: React.FC<AppointmentsModuleProps> = ({
  seniorId,
  appointments,
  onCreate,
  onUpdate,
  onSetStatus,
  onDelete,
}) => {
  const detectedTz = getBrowserTimeZone();
  const timezoneChoices = Array.from(new Set([detectedTz, ...COMMON_TIMEZONES]));

  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [busy, setBusy] = useState(false);

  const [permission, setPermission] = useState<BrowserNotificationPermission>(() =>
    getNotificationPermissionState()
  );
  const [testCheck, setTestCheck] = useState<NotificationDeliveryCheck | null>(null);
  const [testingNotif, setTestingNotif] = useState(false);

  const [title, setTitle] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(new Date().toISOString().slice(0, 10));
  const [appointmentTime, setAppointmentTime] = useState('10:00');
  const [status, setStatus] = useState<AppointmentStatus>('scheduled');
  const [notes, setNotes] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState(30);
  const [timezone, setTimezone] = useState(detectedTz);

  const openAdd = () => {
    setEditing(null);
    setTitle('');
    setDoctorName('');
    setSpecialty('');
    setClinicName('');
    setAppointmentDate(new Date().toISOString().slice(0, 10));
    setAppointmentTime('10:00');
    setStatus('scheduled');
    setNotes('');
    setReminderEnabled(true);
    setReminderMinutesBefore(30);
    setTimezone(detectedTz);
    setModalOpen(true);
  };

  const openEdit = (appt: Appointment) => {
    setEditing(appt);
    setTitle(appt.title);
    setDoctorName(appt.doctorName);
    setSpecialty(appt.specialty);
    setClinicName(appt.clinicName);
    setAppointmentDate(appt.appointmentDate);
    setAppointmentTime(appt.appointmentTime);
    setStatus(appt.status);
    setNotes(appt.notes);
    setReminderEnabled(appt.reminderEnabled !== false);
    setReminderMinutesBefore(appt.reminderMinutesBefore ?? 30);
    setTimezone(appt.timezone || detectedTz);
    setModalOpen(true);
  };

  const handleRequestPermission = async () => {
    const next = await requestBrowserNotificationPermission();
    setPermission(next);
    setTestCheck(null);
  };

  const handleSendTestNotification = async () => {
    setTestingNotif(true);
    try {
      const check = await sendVerifiedBrowserNotification(
        'Senior Well Guard — Reminder Test',
        `Appointment alerts active for timezone ${detectedTz}.`,
        'swg-test-reminder'
      );
      setPermission(check.permission);
      setTestCheck(check);
    } finally {
      setTestingNotif(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        seniorId,
        title,
        doctorName,
        specialty,
        clinicName,
        appointmentDate,
        appointmentTime,
        status,
        notes,
        reminderEnabled,
        reminderMinutesBefore,
        timezone,
      };
      if (editing) {
        await onUpdate(editing.id, payload);
      } else {
        await onCreate(payload);
      }
      setModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const filtered = appointments.filter((a) => {
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      a.title.toLowerCase().includes(q) ||
      a.doctorName.toLowerCase().includes(q) ||
      a.clinicName.toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#12261C]">
            Doctor Appointments &amp; Reminders
          </h2>
          <p className="text-sm text-[#4A6054]">
            Schedule doctor visits with clinic location, timezone-accurate reminders, browser alerts,
            and shared Cloud Firestore sync for Android notifications.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Book Appointment</span>
        </button>
      </div>

      {/* Browser & Android Reminder Settings Banner */}
      <section className="bg-white border border-[#DCE6DF] rounded-xl p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <BellRing className="w-4 h-4 text-[#15803D]" />
              <h3 className="font-display text-sm font-bold text-[#12261C]">
                Reminder Delivery &amp; Timezone Status
              </h3>
              <span
                className={`text-xs font-semibold ${
                  permission === 'granted'
                    ? 'text-[#15803D]'
                    : permission === 'denied'
                    ? 'text-[#DC2626]'
                    : 'text-[#B45309]'
                }`}
              >
                ·{' '}
                {permission === 'granted'
                  ? 'Browser Notifications Enabled'
                  : permission === 'denied'
                  ? 'Browser Notifications Blocked in Settings'
                  : permission === 'unsupported'
                  ? 'Browser Notifications Unsupported'
                  : 'Browser Permission Not Granted'}
              </span>
            </div>
            <p className="text-xs text-[#4A6054]">
              Detected device timezone: <span className="font-mono font-semibold">{detectedTz}</span>.
              Reminder lead times and UTC schedules are saved in Cloud Firestore for both web alerts
              and Android local <span className="font-mono">WorkManager</span> notifications.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {permission === 'default' && (
              <button
                type="button"
                onClick={handleRequestPermission}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Enable Browser Notifications</span>
              </button>
            )}
            {permission !== 'unsupported' && (
              <button
                type="button"
                disabled={testingNotif}
                onClick={handleSendTestNotification}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#12261C] bg-[#F6FAF7] hover:bg-[#E8F5EC] border border-[#C3D4C8] rounded-lg cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#15803D]" />
                <span>{testingNotif ? 'Checking...' : 'Send Test Notification'}</span>
              </button>
            )}
          </div>
        </div>

        {permission === 'denied' && (
          <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
            Notifications are currently blocked by your browser. Allow notifications for this site
            in browser address-bar settings, or download <span className="font-mono">.ics</span>{' '}
            calendar alarms below.
          </p>
        )}

        {testCheck && (
          <div
            className={`text-xs rounded-lg px-3 py-2 border ${
              testCheck.verifiedShown
                ? 'bg-[#E8F5EC] border-[#BBF7D0] text-[#166534]'
                : testCheck.dispatched
                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
            }`}
          >
            {testCheck.detail}
          </div>
        )}
      </section>

      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#EFF5F1] rounded-lg">
          {(['all', 'scheduled', 'completed', 'cancelled'] as const).map((st) => (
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
        <div className="relative md:w-72">
          <Search className="w-4 h-4 text-[#667C70] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search doctor or location..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#C3D4C8] bg-white"
          />
        </div>
      </div>

      <div className="bg-white border border-[#DCE6DF] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <Calendar className="w-8 h-8 text-[#667C70] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#12261C]">No appointments found</p>
            <p className="text-xs text-[#667C70] mt-1">
              Book an appointment to schedule visit reminders across web and Android.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#DCE6DF]">
            {filtered.map((appt) => {
              const triggerMs = getReminderTriggerMs(appt);
              const reminderMins = appt.reminderMinutesBefore ?? 30;
              const tzLabel = appt.timezone || detectedTz;

              return (
                <div
                  key={appt.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <h3 className="text-base font-semibold text-[#12261C]">{appt.title}</h3>
                      <span className="text-xs font-mono text-[#15803D] tabular-nums">
                        · {appt.appointmentDate} at {appt.appointmentTime} ({tzLabel})
                      </span>
                    </div>
                    <p className="text-sm text-[#4A6054] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        {appt.doctorName}
                        {appt.specialty ? ` · ${appt.specialty}` : ''}
                      </span>
                      {appt.clinicName && (
                        <span className="inline-flex items-center gap-1 text-[#12261C]">
                          · <MapPin className="w-3.5 h-3.5 text-[#15803D]" />
                          {appt.clinicName}
                        </span>
                      )}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {appt.reminderEnabled === false ? (
                        <span className="inline-flex items-center gap-1 text-[#667C70]">
                          <BellOff className="w-3.5 h-3.5" />
                          Reminder disabled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-[#15803D]">
                          <BellRing className="w-3.5 h-3.5" />
                          {reminderMins === 0
                            ? 'Reminder at appointment time'
                            : `Reminder ${reminderMins} min before`}
                          {triggerMs !== null &&
                            ` · Triggers ${new Date(triggerMs).toLocaleString(undefined, {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}`}
                        </span>
                      )}
                    </div>

                    {appt.notes && <p className="text-xs text-[#667C70]">{appt.notes}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => downloadAppointmentIcsReminder(appt)}
                      title="Download calendar alarm (.ics) for mobile or desktop calendar notifications"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#12261C] bg-[#F6FAF7] hover:bg-[#E8F5EC] border border-[#C3D4C8] rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#15803D]" />
                      <span>Calendar Alarm</span>
                    </button>
                    <select
                      aria-label={`Status for ${appt.title}`}
                      value={appt.status}
                      onChange={(e) => onSetStatus(appt.id, e.target.value as AppointmentStatus)}
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#C3D4C8] bg-[#F6FAF7] text-[#12261C]"
                    >
                      <option value="scheduled">Scheduled</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => openEdit(appt)}
                      aria-label={`Edit ${appt.title}`}
                      className="p-2 text-[#4A6054] hover:text-[#12261C] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(appt.id)}
                      aria-label={`Delete ${appt.title}`}
                      className="p-2 text-[#4A6054] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#12261C]/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#DCE6DF] rounded-2xl w-full max-w-lg p-6 my-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#12261C]">
                {editing ? 'Edit Appointment' : 'Book Appointment'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#4A6054] hover:bg-[#EFF5F1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">
                  Appointment Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Cardiology Check-up"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Doctor Name
                  </label>
                  <input
                    type="text"
                    required
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    placeholder="Dr. Priya Nair"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Specialty
                  </label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Cardiology"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">
                  Location (Clinic / Hospital Address)
                </label>
                <input
                  type="text"
                  required
                  value={clinicName}
                  onChange={(e) => setClinicName(e.target.value)}
                  placeholder="Greenview Medical Center, Suite 210"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={appointmentDate}
                    onChange={(e) => setAppointmentDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">Time</label>
                  <input
                    type="time"
                    required
                    value={appointmentTime}
                    onChange={(e) => setAppointmentTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
              </div>

              {/* Reminder & Timezone Controls */}
              <div className="p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCE6DF] space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#12261C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reminderEnabled}
                    onChange={(e) => setReminderEnabled(e.target.checked)}
                    className="accent-[#15803D] w-4 h-4"
                  />
                  <span>Enable reminder before appointment (Web &amp; Android sync)</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#12261C] mb-1">
                      Remind Before
                    </label>
                    <select
                      disabled={!reminderEnabled}
                      value={reminderMinutesBefore}
                      onChange={(e) => setReminderMinutesBefore(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8] bg-white disabled:opacity-50"
                    >
                      {REMINDER_LEAD_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#12261C] mb-1">
                      Appointment Timezone
                    </label>
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8] bg-white"
                    >
                      {timezoneChoices.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                          {tz === detectedTz ? ' (Device Local)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Bring lab reports and current prescription list"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#4A6054] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  {busy ? 'Saving...' : editing ? 'Save Changes' : 'Book Appointment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// =============================================================================
// 7. HEALTH RECORD MANAGEMENT MODULE (Add, View, Edit, Delete + Vitals Chart)
// =============================================================================
interface HealthRecordsModuleProps {
  seniorId: string;
  records: HealthRecord[];
  onCreate: (data: Omit<HealthRecord, 'id' | 'createdBy' | 'updatedAt'>) => Promise<void>;
  onUpdate: (id: string, data: Omit<HealthRecord, 'id' | 'createdBy' | 'updatedAt'>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const RECORD_TYPE_LABELS: Record<HealthRecordType, string> = {
  vitals: 'Vitals',
  lab_report: 'Lab Report',
  prescription: 'Prescription',
  allergy: 'Allergy',
  diagnosis: 'Diagnosis',
};

export const HealthRecordsModule: React.FC<HealthRecordsModuleProps> = ({
  seniorId,
  records,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | HealthRecordType>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<HealthRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const [recordType, setRecordType] = useState<HealthRecordType>('vitals');
  const [title, setTitle] = useState('');
  const [recordedDate, setRecordedDate] = useState(new Date().toISOString().slice(0, 10));
  const [systolicBp, setSystolicBp] = useState('');
  const [diastolicBp, setDiastolicBp] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const [bloodSugar, setBloodSugar] = useState('');
  const [oxygenLevel, setOxygenLevel] = useState('');
  const [temperatureC, setTemperatureC] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [notes, setNotes] = useState('');

  const openAdd = () => {
    setEditing(null);
    setRecordType('vitals');
    setTitle('');
    setRecordedDate(new Date().toISOString().slice(0, 10));
    setSystolicBp('');
    setDiastolicBp('');
    setHeartRate('');
    setBloodSugar('');
    setOxygenLevel('');
    setTemperatureC('');
    setDoctorName('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (r: HealthRecord) => {
    setEditing(r);
    setRecordType(r.recordType);
    setTitle(r.title);
    setRecordedDate(r.recordedDate);
    setSystolicBp(r.systolicBp !== null ? String(r.systolicBp) : '');
    setDiastolicBp(r.diastolicBp !== null ? String(r.diastolicBp) : '');
    setHeartRate(r.heartRate !== null ? String(r.heartRate) : '');
    setBloodSugar(r.bloodSugar !== null ? String(r.bloodSugar) : '');
    setOxygenLevel(r.oxygenLevel !== null ? String(r.oxygenLevel) : '');
    setTemperatureC(r.temperatureC !== null ? String(r.temperatureC) : '');
    setDoctorName(r.doctorName);
    setNotes(r.notes);
    setModalOpen(true);
  };

  const parseOptNum = (v: string): number | null => (v.trim() === '' ? null : Number(v));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        seniorId,
        recordType,
        title,
        recordedDate,
        systolicBp: parseOptNum(systolicBp),
        diastolicBp: parseOptNum(diastolicBp),
        heartRate: parseOptNum(heartRate),
        bloodSugar: parseOptNum(bloodSugar),
        oxygenLevel: parseOptNum(oxygenLevel),
        temperatureC: parseOptNum(temperatureC),
        doctorName,
        notes,
      };
      if (editing) {
        await onUpdate(editing.id, payload);
      } else {
        await onCreate(payload);
      }
      setModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const filtered = records.filter((r) => typeFilter === 'all' || r.recordType === typeFilter);

  const isElevatedVital = (r: HealthRecord) =>
    (r.systolicBp !== null && r.systolicBp >= 140) ||
    (r.diastolicBp !== null && r.diastolicBp >= 90) ||
    (r.oxygenLevel !== null && r.oxygenLevel < 94) ||
    (r.bloodSugar !== null && r.bloodSugar >= 200);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#12261C]">Health Records</h2>
          <p className="text-sm text-[#4A6054]">
            Track vitals, lab reports, prescriptions, allergies, and diagnoses with automatic
            abnormal threshold alerts.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Add Health Record</span>
        </button>
      </div>

      {/* Vitals Trend Chart */}
      <div className="bg-white border border-[#DCE6DF] rounded-xl p-5">
        <VitalsTrendChart records={records} />
      </div>

      {/* Segmented Category Filter */}
      <div className="flex items-center gap-1 p-1 bg-[#EFF5F1] rounded-lg overflow-x-auto w-fit max-w-full">
        {(['all', 'vitals', 'lab_report', 'prescription', 'allergy', 'diagnosis'] as const).map(
          (t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                typeFilter === t
                  ? 'bg-white text-[#12261C] shadow-xs'
                  : 'text-[#4A6054] hover:text-[#12261C]'
              }`}
            >
              {t === 'all' ? 'All Records' : RECORD_TYPE_LABELS[t]}
            </button>
          )
        )}
      </div>

      {/* Records List */}
      <div className="bg-white border border-[#DCE6DF] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <HeartPulse className="w-8 h-8 text-[#667C70] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#12261C]">No health records yet</p>
            <p className="text-xs text-[#667C70] mt-1">
              Log vitals, lab reports, or allergy details to maintain a complete history.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#DCE6DF]">
            {filtered.map((rec) => {
              const warning = isElevatedVital(rec);
              return (
                <div
                  key={rec.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="text-base font-semibold text-[#12261C]">{rec.title}</h3>
                      <span className="text-xs text-[#667C70]">
                        · {RECORD_TYPE_LABELS[rec.recordType]} ·{' '}
                        <span className="font-mono tabular-nums">{rec.recordedDate}</span>
                      </span>
                      {warning && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309]">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Needs review
                        </span>
                      )}
                    </div>

                    {(rec.systolicBp !== null ||
                      rec.heartRate !== null ||
                      rec.bloodSugar !== null ||
                      rec.oxygenLevel !== null ||
                      rec.temperatureC !== null) && (
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono text-[#12261C] tabular-nums pt-1">
                        {rec.systolicBp !== null && (
                          <span>
                            BP: {rec.systolicBp}/{rec.diastolicBp ?? '--'} mmHg
                          </span>
                        )}
                        {rec.heartRate !== null && <span>HR: {rec.heartRate} bpm</span>}
                        {rec.bloodSugar !== null && <span>Sugar: {rec.bloodSugar} mg/dL</span>}
                        {rec.oxygenLevel !== null && <span>SpO2: {rec.oxygenLevel}%</span>}
                        {rec.temperatureC !== null && <span>Temp: {rec.temperatureC}°C</span>}
                      </div>
                    )}

                    {rec.doctorName && (
                      <p className="text-xs text-[#667C70]">Recorded by / Clinician: {rec.doctorName}</p>
                    )}
                    {rec.notes && <p className="text-sm text-[#4A6054]">{rec.notes}</p>}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(rec)}
                      aria-label={`Edit ${rec.title}`}
                      className="p-2 text-[#4A6054] hover:text-[#12261C] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(rec.id)}
                      aria-label={`Delete ${rec.title}`}
                      className="p-2 text-[#4A6054] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#12261C]/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#DCE6DF] rounded-2xl w-full max-w-lg p-6 my-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#12261C]">
                {editing ? 'Edit Health Record' : 'Add Health Record'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#4A6054] hover:bg-[#EFF5F1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Record Type
                  </label>
                  <select
                    value={recordType}
                    onChange={(e) => setRecordType(e.target.value as HealthRecordType)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  >
                    <option value="vitals">Vitals</option>
                    <option value="lab_report">Lab Report</option>
                    <option value="prescription">Prescription</option>
                    <option value="allergy">Allergy</option>
                    <option value="diagnosis">Diagnosis</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={recordedDate}
                    onChange={(e) => setRecordedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Morning Blood Pressure & Glucose Check"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Systolic BP
                  </label>
                  <input
                    type="number"
                    min={40}
                    max={300}
                    value={systolicBp}
                    onChange={(e) => setSystolicBp(e.target.value)}
                    placeholder="120"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Diastolic BP
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={200}
                    value={diastolicBp}
                    onChange={(e) => setDiastolicBp(e.target.value)}
                    placeholder="78"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Heart Rate (bpm)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={250}
                    value={heartRate}
                    onChange={(e) => setHeartRate(e.target.value)}
                    placeholder="72"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Blood Sugar (mg/dL)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={600}
                    value={bloodSugar}
                    onChange={(e) => setBloodSugar(e.target.value)}
                    placeholder="108"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    SpO2 (%)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={oxygenLevel}
                    onChange={(e) => setOxygenLevel(e.target.value)}
                    placeholder="98"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Temp (°C)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={30}
                    max={44}
                    value={temperatureC}
                    onChange={(e) => setTemperatureC(e.target.value)}
                    placeholder="36.6"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">
                  Clinician / Recorded By
                </label>
                <input
                  type="text"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  placeholder="Dr. Arvind Rao / Self-Monitored"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">
                  Clinical Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Observations, lab findings, or symptoms"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#4A6054] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  {busy ? 'Saving...' : editing ? 'Save Changes' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// =============================================================================
// 8. EMERGENCY CONTACTS MODULE (Add, View, Edit, Delete, Direct Dial)
// =============================================================================
interface EmergencyContactsModuleProps {
  seniorId: string;
  contacts: EmergencyContact[];
  onCreate: (data: Omit<EmergencyContact, 'id' | 'updatedAt'>) => Promise<void>;
  onUpdate: (id: string, data: Omit<EmergencyContact, 'id' | 'updatedAt'>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const EmergencyContactsModule: React.FC<EmergencyContactsModuleProps> = ({
  seniorId,
  contacts,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmergencyContact | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [notes, setNotes] = useState('');

  const openAdd = () => {
    setEditing(null);
    setName('');
    setRelationship('');
    setPhone('');
    setEmail('');
    setIsPrimary(contacts.length === 0);
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (c: EmergencyContact) => {
    setEditing(c);
    setName(c.name);
    setRelationship(c.relationship);
    setPhone(c.phone);
    setEmail(c.email);
    setIsPrimary(c.isPrimary);
    setNotes(c.notes);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = { seniorId, name, relationship, phone, email, isPrimary, notes };
      if (editing) {
        await onUpdate(editing.id, payload);
      } else {
        await onCreate(payload);
      }
      setModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#12261C]">Emergency Contacts</h2>
          <p className="text-sm text-[#4A6054]">
            Maintain verified doctors, family responders, and ambulance dispatch contacts.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Add Contact</span>
        </button>
      </div>

      {contacts.length === 0 ? (
        <div className="bg-white border border-[#DCE6DF] rounded-xl py-12 px-4 text-center">
          <PhoneCall className="w-8 h-8 text-[#667C70] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#12261C]">No emergency contacts added</p>
          <p className="text-xs text-[#667C70] mt-1">
            Add at least one primary family or physician phone number.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {contacts.map((c) => (
            <div
              key={c.id}
              className="bg-white border border-[#DCE6DF] rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#12261C] flex items-center gap-1.5">
                      <span>{c.name}</span>
                      {c.isPrimary && (
                        <Star className="w-4 h-4 text-[#15803D] fill-[#15803D] shrink-0" />
                      )}
                    </h3>
                    <p className="text-xs text-[#667C70] mt-0.5">
                      {c.relationship || 'Emergency Contact'}
                      {c.isPrimary ? ' · Primary Contact' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      aria-label={`Edit ${c.name}`}
                      className="p-1.5 text-[#4A6054] hover:text-[#12261C] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(c.id)}
                      aria-label={`Delete ${c.name}`}
                      className="p-1.5 text-[#4A6054] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <p className="mt-3 font-mono text-sm font-semibold text-[#12261C] tabular-nums">
                  {c.phone}
                </p>
                {c.email && <p className="text-xs text-[#4A6054] mt-0.5">{c.email}</p>}
                {c.notes && <p className="text-xs text-[#667C70] mt-2 leading-relaxed">{c.notes}</p>}
              </div>

              <div className="pt-3 border-t border-[#DCE6DF] flex items-center gap-3">
                {(() => {
                  const telUri = buildTelUri(c.phone);
                  if (!telUri) {
                    return (
                      <span className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
                        Invalid phone number
                      </span>
                    );
                  }
                  return (
                    <a
                      href={telUri}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call Now</span>
                    </a>
                  );
                })()}
                {c.email && (
                  <a
                    href={`mailto:${c.email}`}
                    className="text-xs font-semibold text-[#15803D] hover:underline"
                  >
                    Send Email
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#12261C]/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#DCE6DF] rounded-2xl w-full max-w-md p-6 my-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#12261C]">
                {editing ? 'Edit Emergency Contact' : 'Add Emergency Contact'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#4A6054] hover:bg-[#EFF5F1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rohan Sharma"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">
                    Relationship
                  </label>
                  <input
                    type="text"
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    placeholder="Son / Cardiologist"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Enter number with country code"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C3D4C8]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">
                  Email (optional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="contact@example.com"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#12261C] mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Lives 10 minutes away; has spare house key"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C3D4C8]"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-[#12261C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  className="accent-[#15803D] w-4 h-4"
                />
                <span>Set as Primary Emergency Contact</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#4A6054] hover:bg-[#EFF5F1] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
