export type UserRole = 'elderly' | 'family' | 'caregiver';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  phone: string;
  dateOfBirth: string;
  bloodGroup: string;
  medicalSummary: string;
  careCode: string | null;
  createdAt: string;
}

export interface LinkedSenior extends UserProfile {
  relationship: string;
  linkedAt: string;
}

export interface CareTeamMember {
  linkId: string;
  memberId: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'family' | 'caregiver';
  relationship: string;
  linkedAt: string;
}

export type MedicineTimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night';
export type MedicineStatus = 'pending' | 'taken' | 'missed';

export interface Medicine {
  id: string;
  seniorId: string;
  name: string;
  dosage: string;
  frequency: string;
  scheduleTime: string;
  timeOfDay: MedicineTimeOfDay;
  instructions: string;
  prescribedBy: string;
  status: MedicineStatus;
  lastTakenAt: string | null;
  createdBy: string;
  updatedAt: string;
}

export type AppointmentStatus = 'scheduled' | 'completed' | 'cancelled';

export interface Appointment {
  id: string;
  seniorId: string;
  title: string;
  doctorName: string;
  specialty: string;
  clinicName: string;
  appointmentDate: string;
  appointmentTime: string;
  status: AppointmentStatus;
  notes: string;
  reminderEnabled?: boolean;
  reminderMinutesBefore?: number;
  timezone?: string;
  reminderScheduledAt?: string | null;
  createdBy: string;
  updatedAt: string;
}

export type HealthRecordType =
  | 'vitals'
  | 'lab_report'
  | 'prescription'
  | 'allergy'
  | 'diagnosis';

export interface HealthRecord {
  id: string;
  seniorId: string;
  recordType: HealthRecordType;
  title: string;
  recordedDate: string;
  systolicBp: number | null;
  diastolicBp: number | null;
  heartRate: number | null;
  bloodSugar: number | null;
  oxygenLevel: number | null;
  temperatureC: number | null;
  doctorName: string;
  notes: string;
  createdBy: string;
  updatedAt: string;
}

export interface EmergencyContact {
  id: string;
  seniorId: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  isPrimary: boolean;
  notes: string;
  updatedAt: string;
}

export type SosSeverity = 'urgent' | 'critical';
export type SosStatus = 'active' | 'acknowledged' | 'resolved';

export interface SosAlert {
  id: string;
  seniorId: string;
  seniorName: string;
  triggeredById: string;
  triggeredByName: string;
  severity: SosSeverity;
  message: string;
  location: string;
  status: SosStatus;
  responderName: string | null;
  resolutionNotes: string | null;
  calledContactName?: string | null;
  calledContactPhone?: string | null;
  callConfirmed?: boolean;
  callConfirmedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SosDispatchResult {
  alert: SosAlert;
  notifiedRecipientCount: number;
  externalSmsSent: boolean;
  externalEmailSent: boolean;
}

export type NotificationCategory =
  | 'sos'
  | 'medicine'
  | 'appointment'
  | 'health'
  | 'care_circle';

export interface NotificationItem {
  id: string;
  recipientId: string;
  seniorId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface IntegrationStatus {
  backendMode: 'firebase';
  nodeApiReady: boolean;
  sqliteDatabaseReady: boolean;
  firebaseClientConfigured: boolean;
  firestoreReachable?: boolean;
  firebaseProjectId?: string;
  firestoreDatabaseId?: string;
  paidIntegrationsEnabled?: boolean;
  smsAlertsConfigured: boolean;
  emailAlertsConfigured: boolean;
  firestoreRulesIncluded: boolean;
}

export interface DashboardBundle {
  senior: UserProfile;
  careTeam: CareTeamMember[];
  medicines: Medicine[];
  appointments: Appointment[];
  healthRecords: HealthRecord[];
  emergencyContacts: EmergencyContact[];
  sosAlerts: SosAlert[];
  notifications: NotificationItem[];
}
