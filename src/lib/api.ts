import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateAuthProfile,
} from 'firebase/auth';
import { firebaseAuth, googleProvider } from './firebase';
import type {
  Appointment,
  AppointmentStatus,
  CareTeamMember,
  DashboardBundle,
  EmergencyContact,
  HealthRecord,
  IntegrationStatus,
  LinkedSenior,
  Medicine,
  MedicineStatus,
  SosAlert,
  SosSeverity,
  SosStatus,
  UserProfile,
  UserRole,
} from '../types/healthcare';

function mapFirebaseAuthError(err: unknown): Error {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method -> Email/Password). Enable it there or use "Continue with Google".'
    );
  }
  if (code === 'auth/email-already-in-use') {
    return new Error('An account with this email already exists in Firebase Authentication.');
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return new Error('Invalid email or password.');
  }
  if (code === 'auth/popup-closed-by-user') {
    return new Error('Google sign-in popup was closed before completing.');
  }
  if (err instanceof Error) return err;
  return new Error('Authentication failed.');
}

async function getBearerToken(): Promise<string> {
  const user = firebaseAuth.currentUser;
  if (!user) {
    throw new Error('You must sign in with Firebase Authentication first.');
  }
  return user.getIdToken();
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  requireAuth = true
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (requireAuth) {
    const token = await getBearerToken();
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
  phone?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  medicalSummary?: string;
  careCode?: string;
  relationship?: string;
  includeStarterPlan?: boolean;
}

export interface OnboardPayload {
  fullName: string;
  role: UserRole;
  phone?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  medicalSummary?: string;
  careCode?: string;
  relationship?: string;
  includeStarterPlan?: boolean;
}

export const healthcareApi = {
  async getIntegrationStatus(): Promise<IntegrationStatus> {
    return apiRequest<IntegrationStatus>('/api/system/integrations', {}, false);
  },

  async verifyFirestoreRoundTrip(): Promise<{
    verified: boolean;
    projectId: string;
    databaseId: string;
    userId: string;
    latencyMs: number;
  }> {
    return apiRequest('/api/system/verify-firestore', { method: 'POST' });
  },

  // ---------------------------------------------------------------------------
  // Firebase Authentication + Express Onboarding
  // ---------------------------------------------------------------------------
  async register(payload: RegisterPayload): Promise<{ user: UserProfile }> {
    try {
      const cred = await createUserWithEmailAndPassword(
        firebaseAuth,
        payload.email.trim().toLowerCase(),
        payload.password
      );
      await firebaseUpdateAuthProfile(cred.user, {
        displayName: payload.fullName.trim(),
      }).catch(() => {});

      const res = await apiRequest<{ user: UserProfile }>('/api/auth/onboard', {
        method: 'POST',
        body: JSON.stringify({
          fullName: payload.fullName,
          role: payload.role,
          phone: payload.phone,
          dateOfBirth: payload.dateOfBirth,
          bloodGroup: payload.bloodGroup,
          medicalSummary: payload.medicalSummary,
          careCode: payload.careCode,
          relationship: payload.relationship,
          includeStarterPlan: payload.includeStarterPlan ?? true,
        }),
      });
      return res;
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  },

  async login(
    email: string,
    password: string
  ): Promise<{ user: UserProfile | null; needsOnboarding: boolean }> {
    try {
      await signInWithEmailAndPassword(
        firebaseAuth,
        email.trim().toLowerCase(),
        password
      );
      return await apiRequest<{ user: UserProfile | null; needsOnboarding: boolean }>(
        '/api/auth/me'
      );
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  },

  async signInWithGoogle(): Promise<{
    user: UserProfile | null;
    needsOnboarding: boolean;
    suggestedName: string;
    suggestedEmail: string;
  }> {
    try {
      const cred = await signInWithPopup(firebaseAuth, googleProvider);
      const me = await apiRequest<{ user: UserProfile | null; needsOnboarding: boolean }>(
        '/api/auth/me'
      );
      return {
        ...me,
        suggestedName: cred.user.displayName || '',
        suggestedEmail: cred.user.email || '',
      };
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  },

  async getCurrentProfile(): Promise<{ user: UserProfile | null; needsOnboarding: boolean }> {
    return apiRequest<{ user: UserProfile | null; needsOnboarding: boolean }>('/api/auth/me');
  },

  async completeOnboarding(payload: OnboardPayload): Promise<{ user: UserProfile }> {
    return apiRequest<{ user: UserProfile }>('/api/auth/onboard', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async logout(): Promise<void> {
    await firebaseSignOut(firebaseAuth);
  },

  async updateProfile(data: {
    fullName: string;
    phone: string;
    dateOfBirth: string;
    bloodGroup: string;
    medicalSummary: string;
  }): Promise<UserProfile> {
    const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.user;
  },

  // ---------------------------------------------------------------------------
  // Care Circle
  // ---------------------------------------------------------------------------
  async getCareCircle(): Promise<{
    linkedSeniors: LinkedSenior[];
    careTeam: CareTeamMember[];
  }> {
    return apiRequest('/api/care-circle');
  },

  async linkSeniorByCode(careCode: string, relationship: string): Promise<LinkedSenior> {
    const res = await apiRequest<{ senior: LinkedSenior }>('/api/care-circle/link', {
      method: 'POST',
      body: JSON.stringify({ careCode, relationship }),
    });
    return res.senior;
  },

  async createManagedSenior(payload: {
    fullName: string;
    phone: string;
    dateOfBirth: string;
    bloodGroup: string;
    medicalSummary: string;
    relationship: string;
    includeStarterPlan: boolean;
  }): Promise<LinkedSenior> {
    const res = await apiRequest<{ senior: LinkedSenior }>('/api/care-circle/create-senior', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.senior;
  },

  async unlinkCareMember(linkId: string): Promise<void> {
    await apiRequest(`/api/care-circle/links/${encodeURIComponent(linkId)}`, {
      method: 'DELETE',
    });
  },

  // ---------------------------------------------------------------------------
  // Dashboard Bundle
  // ---------------------------------------------------------------------------
  async getDashboard(seniorId: string): Promise<DashboardBundle> {
    return apiRequest<DashboardBundle>(`/api/dashboard/${encodeURIComponent(seniorId)}`);
  },

  // ---------------------------------------------------------------------------
  // Medicines
  // ---------------------------------------------------------------------------
  async createMedicine(
    payload: Omit<Medicine, 'id' | 'lastTakenAt' | 'createdBy' | 'updatedAt'>
  ): Promise<Medicine> {
    const res = await apiRequest<{ medicine: Medicine }>('/api/medicines', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.medicine;
  },

  async updateMedicine(
    id: string,
    payload: Omit<Medicine, 'id' | 'lastTakenAt' | 'createdBy' | 'updatedAt'>
  ): Promise<Medicine> {
    const res = await apiRequest<{ medicine: Medicine }>(`/api/medicines/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return res.medicine;
  },

  async setMedicineStatus(id: string, status: MedicineStatus): Promise<Medicine> {
    const res = await apiRequest<{ medicine: Medicine }>(
      `/api/medicines/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) }
    );
    return res.medicine;
  },

  async deleteMedicine(id: string): Promise<void> {
    await apiRequest(`/api/medicines/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // ---------------------------------------------------------------------------
  // Appointments
  // ---------------------------------------------------------------------------
  async createAppointment(
    payload: Omit<Appointment, 'id' | 'createdBy' | 'updatedAt'>
  ): Promise<Appointment> {
    const res = await apiRequest<{ appointment: Appointment }>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.appointment;
  },

  async updateAppointment(
    id: string,
    payload: Omit<Appointment, 'id' | 'createdBy' | 'updatedAt'>
  ): Promise<Appointment> {
    const res = await apiRequest<{ appointment: Appointment }>(
      `/api/appointments/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    );
    return res.appointment;
  },

  async setAppointmentStatus(id: string, status: AppointmentStatus): Promise<Appointment> {
    const res = await apiRequest<{ appointment: Appointment }>(
      `/api/appointments/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) }
    );
    return res.appointment;
  },

  async deleteAppointment(id: string): Promise<void> {
    await apiRequest(`/api/appointments/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // ---------------------------------------------------------------------------
  // Health Records
  // ---------------------------------------------------------------------------
  async createHealthRecord(
    payload: Omit<HealthRecord, 'id' | 'createdBy' | 'updatedAt'>
  ): Promise<HealthRecord> {
    const res = await apiRequest<{ healthRecord: HealthRecord }>('/api/health-records', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.healthRecord;
  },

  async updateHealthRecord(
    id: string,
    payload: Omit<HealthRecord, 'id' | 'createdBy' | 'updatedAt'>
  ): Promise<HealthRecord> {
    const res = await apiRequest<{ healthRecord: HealthRecord }>(
      `/api/health-records/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    );
    return res.healthRecord;
  },

  async deleteHealthRecord(id: string): Promise<void> {
    await apiRequest(`/api/health-records/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // ---------------------------------------------------------------------------
  // Emergency Contacts
  // ---------------------------------------------------------------------------
  async createEmergencyContact(
    payload: Omit<EmergencyContact, 'id' | 'updatedAt'>
  ): Promise<EmergencyContact> {
    const res = await apiRequest<{ contact: EmergencyContact }>('/api/emergency-contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.contact;
  },

  async updateEmergencyContact(
    id: string,
    payload: Omit<EmergencyContact, 'id' | 'updatedAt'>
  ): Promise<EmergencyContact> {
    const res = await apiRequest<{ contact: EmergencyContact }>(
      `/api/emergency-contacts/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    );
    return res.contact;
  },

  async deleteEmergencyContact(id: string): Promise<void> {
    await apiRequest(`/api/emergency-contacts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // ---------------------------------------------------------------------------
  // SOS Alerts
  // ---------------------------------------------------------------------------
  async triggerSosAlert(payload: {
    seniorId: string;
    severity: SosSeverity;
    message: string;
    location: string;
    calledContactName?: string | null;
    calledContactPhone?: string | null;
    callConfirmed?: boolean;
  }): Promise<{
    alert: SosAlert;
    notifiedRecipientCount: number;
    externalSmsSent: boolean;
    externalEmailSent: boolean;
  }> {
    return apiRequest('/api/sos-alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async confirmSosCall(
    id: string,
    calledContactName: string,
    calledContactPhone: string,
    callConfirmed: boolean
  ): Promise<SosAlert> {
    const res = await apiRequest<{ alert: SosAlert }>(
      `/api/sos-alerts/${encodeURIComponent(id)}/call-confirmation`,
      {
        method: 'PATCH',
        body: JSON.stringify({ calledContactName, calledContactPhone, callConfirmed }),
      }
    );
    return res.alert;
  },

  async updateSosAlert(id: string, status: SosStatus, resolutionNotes: string): Promise<SosAlert> {
    const res = await apiRequest<{ alert: SosAlert }>(`/api/sos-alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, resolutionNotes }),
    });
    return res.alert;
  },

  async deleteSosAlert(id: string): Promise<void> {
    await apiRequest(`/api/sos-alerts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // ---------------------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------------------
  async sendCareNote(seniorId: string, title: string, message: string): Promise<void> {
    await apiRequest('/api/notifications', {
      method: 'POST',
      body: JSON.stringify({ seniorId, title, message }),
    });
  },

  async markNotificationRead(id: string): Promise<void> {
    await apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
  },

  async markAllNotificationsRead(): Promise<void> {
    await apiRequest('/api/notifications/read-all', { method: 'PATCH' });
  },

  async deleteNotification(id: string): Promise<void> {
    await apiRequest(`/api/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
