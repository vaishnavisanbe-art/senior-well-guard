import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  createFirestoreDoc,
  deleteFirestoreDoc,
  firebaseConfig,
  FirestoreRestError,
  getFirestoreDoc,
  probeFirestoreConnection,
  queryFirestoreCollection,
  updateFirestoreDoc,
  verifyFirebaseBearerToken,
} from './firestoreRest.ts';
import type {
  Appointment,
  CareTeamMember,
  EmergencyContact,
  HealthRecord,
  LinkedSenior,
  Medicine,
  NotificationItem,
  SosAlert,
  UserProfile,
  UserRole,
} from '../src/types/healthcare.ts';

interface FirebaseAuthenticatedRequest extends Request {
  firebaseUid?: string;
  firebaseEmail?: string;
  firebaseName?: string;
  firebaseIdToken?: string;
}

interface ElderlyProfileDoc {
  id: string;
  ownerUid: string;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  bloodGroup: string;
  medicalSummary: string;
  careCode: string;
  createdAt: string;
  updatedAt: string;
}

interface CareCodeDoc {
  careCode: string;
  seniorId: string;
  seniorName: string;
  createdAt: string;
}

interface CaregiverLinkDoc {
  id: string;
  seniorId: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  memberPhone: string;
  memberRole: 'family' | 'caregiver';
  relationship: string;
  createdAt: string;
}

async function requireFirebaseAuth(
  req: FirebaseAuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Firebase authentication token required.' });
    return;
  }

  const idToken = header.slice('Bearer '.length).trim();
  try {
    const decoded = await verifyFirebaseBearerToken(idToken);
    req.firebaseUid = decoded.uid;
    req.firebaseEmail = decoded.email ?? '';
    req.firebaseName = typeof decoded.name === 'string' ? decoded.name : '';
    req.firebaseIdToken = idToken;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
  }
}

function handleApiError(res: Response, err: unknown): void {
  if (err instanceof FirestoreRestError) {
    if (err.status === 403) {
      res.status(403).json({ error: 'Permission denied by Firestore security rules.' });
      return;
    }
    if (err.status === 404) {
      res.status(404).json({ error: 'Requested record was not found in Cloud Firestore.' });
      return;
    }
    res.status(err.status >= 400 && err.status < 600 ? err.status : 500).json({
      error: err.message,
    });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  res.status(500).json({ error: msg });
}

async function generateUniqueCareCode(idToken: string): Promise<string> {
  for (let i = 0; i < 12; i++) {
    const code = `SWG-${crypto.randomInt(1000, 9999)}`;
    const existing = await getFirestoreDoc<CareCodeDoc>('care_codes', code, idToken);
    if (!existing) return code;
  }
  return `SWG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function toUserProfileFromSenior(s: ElderlyProfileDoc): UserProfile {
  return {
    id: s.id,
    fullName: s.fullName,
    email: s.email || '',
    role: 'elderly',
    phone: s.phone || '',
    dateOfBirth: s.dateOfBirth || '',
    bloodGroup: s.bloodGroup || '',
    medicalSummary: s.medicalSummary || '',
    careCode: s.careCode,
    createdAt: s.createdAt,
  };
}

async function notifyCareCircle(params: {
  seniorId: string;
  category: NotificationItem['category'];
  title: string;
  message: string;
  idToken: string;
  excludeUid?: string;
  includeSenior?: boolean;
}): Promise<number> {
  const now = new Date().toISOString();
  const recipients = new Set<string>();

  if (params.includeSenior !== false) {
    recipients.add(params.seniorId);
  }

  const seniorDoc = await getFirestoreDoc<ElderlyProfileDoc>(
    'elderly_profiles',
    params.seniorId,
    params.idToken
  );
  if (seniorDoc?.ownerUid && params.includeSenior !== false) {
    recipients.add(seniorDoc.ownerUid);
  }

  const links = await queryFirestoreCollection<CaregiverLinkDoc>(
    'caregivers',
    'seniorId',
    params.seniorId,
    params.idToken
  );
  for (const link of links) {
    recipients.add(link.memberId);
  }

  if (params.excludeUid) {
    recipients.delete(params.excludeUid);
  }

  await Promise.all(
    Array.from(recipients).map((recipientId) =>
      createFirestoreDoc(
        'notifications',
        {
          recipientId,
          seniorId: params.seniorId,
          category: params.category,
          title: params.title.slice(0, 140),
          message: params.message.slice(0, 500),
          isRead: false,
          createdAt: now,
        },
        params.idToken
      )
    )
  );
  return recipients.size;
}

function normalizeTimeZone(tz?: string): string {
  const candidate = (tz || '').trim();
  if (!candidate) return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

function computeReminderScheduledAt(
  appointmentDate: string,
  appointmentTime: string,
  timezone: string,
  reminderEnabled: boolean,
  reminderMinutesBefore: number
): string | null {
  if (!reminderEnabled) return null;
  const dateParts = appointmentDate.split('-').map(Number);
  const timeParts = appointmentTime.split(':').map(Number);
  if (dateParts.length !== 3 || timeParts.length < 2 || dateParts.some(Number.isNaN) || timeParts.some(Number.isNaN)) {
    return null;
  }
  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
  const tz = normalizeTimeZone(timezone);

  const wallOffset = (utcMs: number): number => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date(utcMs));
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    const h = map.hour === 24 ? 0 : map.hour;
    const asUtc = Date.UTC(map.year, map.month - 1, map.day, h, map.minute, map.second);
    return asUtc - utcMs;
  };

  const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const firstOffset = wallOffset(guess);
  const refined = guess - firstOffset;
  const secondOffset = wallOffset(refined);
  const apptUtcMs = guess - secondOffset;
  return new Date(apptUtcMs - reminderMinutesBefore * 60_000).toISOString();
}

async function seedStarterCarePlanFirestore(
  seniorId: string,
  creatorUid: string,
  idToken: string
): Promise<void> {
  const now = new Date();
  const isoNow = now.toISOString();
  const offsetDate = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };

  await Promise.all([
    createFirestoreDoc(
      'medicines',
      {
        seniorId,
        name: 'Amlodipine',
        dosage: '5 mg tablet',
        frequency: 'Once daily',
        scheduleTime: '08:00',
        timeOfDay: 'morning',
        instructions: 'Take after breakfast with water.',
        prescribedBy: 'Dr. Priya Nair (Cardiology)',
        status: 'taken',
        lastTakenAt: isoNow,
        createdBy: creatorUid,
        updatedAt: isoNow,
      },
      idToken
    ),
    createFirestoreDoc(
      'medicines',
      {
        seniorId,
        name: 'Metformin ER',
        dosage: '500 mg tablet',
        frequency: 'Twice daily',
        scheduleTime: '13:00',
        timeOfDay: 'afternoon',
        instructions: 'Take with lunch.',
        prescribedBy: 'Dr. Arvind Rao (Internal Medicine)',
        status: 'pending',
        lastTakenAt: null,
        createdBy: creatorUid,
        updatedAt: isoNow,
      },
      idToken
    ),
    createFirestoreDoc(
      'appointments',
      {
        seniorId,
        title: 'Quarterly Cardiology Follow-Up',
        doctorName: 'Dr. Priya Nair',
        specialty: 'Cardiology',
        clinicName: 'Greenview Heart & Wellness Clinic',
        appointmentDate: offsetDate(3),
        appointmentTime: '10:30',
        status: 'scheduled',
        notes: 'Bring recent blood pressure log.',
        reminderEnabled: true,
        reminderMinutesBefore: 60,
        timezone: 'UTC',
        reminderScheduledAt: computeReminderScheduledAt(offsetDate(3), '10:30', 'UTC', true, 60),
        createdBy: creatorUid,
        updatedAt: isoNow,
      },
      idToken
    ),
    createFirestoreDoc(
      'health_records',
      {
        seniorId,
        recordType: 'vitals',
        title: 'Baseline Vitals Check',
        recordedDate: offsetDate(-2),
        systolicBp: 126,
        diastolicBp: 78,
        heartRate: 72,
        bloodSugar: 110,
        oxygenLevel: 98,
        temperatureC: 36.6,
        doctorName: 'Home Nurse Check',
        notes: 'Steady blood pressure and healthy oxygen saturation.',
        createdBy: creatorUid,
        updatedAt: isoNow,
      },
      idToken
    ),
    createFirestoreDoc(
      'health_records',
      {
        seniorId,
        recordType: 'vitals',
        title: 'Today Vitals Log',
        recordedDate: offsetDate(0),
        systolicBp: 122,
        diastolicBp: 76,
        heartRate: 70,
        bloodSugar: 105,
        oxygenLevel: 99,
        temperatureC: 36.6,
        doctorName: 'Self-Monitored',
        notes: 'Resting readings within normal target range.',
        createdBy: creatorUid,
        updatedAt: isoNow,
      },
      idToken
    ),
    createFirestoreDoc(
      'notifications',
      {
        recipientId: creatorUid,
        seniorId,
        category: 'care_circle',
        title: 'Cloud Firestore Connected',
        message:
          'Starter care schedule saved to Cloud Firestore. You can edit or delete any record anytime.',
        isRead: false,
        createdAt: isoNow,
      },
      idToken
    ),
  ]);
}

// Validation Schemas
const onboardSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  role: z.enum(['elderly', 'family', 'caregiver']),
  phone: z.string().trim().max(32).optional().default(''),
  dateOfBirth: z.string().trim().max(20).optional().default(''),
  bloodGroup: z.string().trim().max(12).optional().default(''),
  medicalSummary: z.string().trim().max(1000).optional().default(''),
  careCode: z.string().trim().max(16).optional().default(''),
  relationship: z.string().trim().max(80).optional().default(''),
  includeStarterPlan: z.boolean().optional().default(true),
});

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(32).default(''),
  dateOfBirth: z.string().trim().max(20).default(''),
  bloodGroup: z.string().trim().max(12).default(''),
  medicalSummary: z.string().trim().max(1000).default(''),
});

const linkSeniorSchema = z.object({
  careCode: z.string().trim().min(4).max(16),
  relationship: z.string().trim().min(2).max(80),
});

const createManagedSeniorSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(32).optional().default(''),
  dateOfBirth: z.string().trim().max(20).optional().default(''),
  bloodGroup: z.string().trim().max(12).optional().default(''),
  medicalSummary: z.string().trim().max(1000).optional().default(''),
  relationship: z.string().trim().min(2).max(80),
  includeStarterPlan: z.boolean().optional().default(true),
});

const medicineSchema = z.object({
  seniorId: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(120),
  dosage: z.string().trim().min(1).max(80),
  frequency: z.string().trim().max(80).default('Once daily'),
  scheduleTime: z.string().trim().min(3).max(16),
  timeOfDay: z.enum(['morning', 'afternoon', 'evening', 'night']),
  instructions: z.string().trim().max(500).optional().default(''),
  prescribedBy: z.string().trim().max(120).optional().default(''),
  status: z.enum(['pending', 'taken', 'missed']).optional().default('pending'),
});

const appointmentSchema = z.object({
  seniorId: z.string().min(1).max(128),
  title: z.string().trim().min(1).max(140),
  doctorName: z.string().trim().min(1).max(120),
  specialty: z.string().trim().max(100).optional().default(''),
  clinicName: z.string().trim().max(140).optional().default(''),
  appointmentDate: z.string().trim().min(8).max(20),
  appointmentTime: z.string().trim().min(3).max(16),
  status: z.enum(['scheduled', 'completed', 'cancelled']).optional().default('scheduled'),
  notes: z.string().trim().max(600).optional().default(''),
  reminderEnabled: z.boolean().optional().default(true),
  reminderMinutesBefore: z.coerce.number().int().min(0).max(10080).optional().default(30),
  timezone: z.string().trim().max(64).optional().default('UTC'),
});

const optionalNum = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().min(min).max(max).nullable()
  );

const healthRecordSchema = z.object({
  seniorId: z.string().min(1).max(128),
  recordType: z.enum(['vitals', 'lab_report', 'prescription', 'allergy', 'diagnosis']),
  title: z.string().trim().min(1).max(140),
  recordedDate: z.string().trim().min(8).max(20),
  systolicBp: optionalNum(40, 300).optional().default(null),
  diastolicBp: optionalNum(20, 200).optional().default(null),
  heartRate: optionalNum(20, 250).optional().default(null),
  bloodSugar: optionalNum(20, 600).optional().default(null),
  oxygenLevel: optionalNum(50, 100).optional().default(null),
  temperatureC: optionalNum(30, 44).optional().default(null),
  doctorName: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

const emergencyContactSchema = z.object({
  seniorId: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(120),
  relationship: z.string().trim().max(80).optional().default(''),
  phone: z.string().trim().min(3).max(32),
  email: z.string().trim().max(160).optional().default(''),
  isPrimary: z.boolean().optional().default(false),
  notes: z.string().trim().max(400).optional().default(''),
});

const sosCreateSchema = z.object({
  seniorId: z.string().min(1).max(128),
  severity: z.enum(['urgent', 'critical']).default('critical'),
  message: z.string().trim().min(1).max(500),
  location: z.string().trim().max(200).optional().default('Home Residence'),
  calledContactName: z.string().trim().max(120).nullable().optional().default(null),
  calledContactPhone: z.string().trim().max(32).nullable().optional().default(null),
  callConfirmed: z.boolean().optional().default(false),
});

const sosUpdateSchema = z.object({
  status: z.enum(['active', 'acknowledged', 'resolved']),
  resolutionNotes: z.string().trim().max(500).optional().default(''),
});

const sosCallConfirmSchema = z.object({
  calledContactName: z.string().trim().min(1).max(120),
  calledContactPhone: z.string().trim().min(3).max(32),
  callConfirmed: z.boolean(),
});

const careNoteSchema = z.object({
  seniorId: z.string().min(1).max(128),
  title: z.string().trim().min(2).max(140),
  message: z.string().trim().min(2).max(500),
});

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', async (_req, res) => {
    const probe = await probeFirestoreConnection();
    res.json({
      ok: true,
      service: 'senior-well-guard-api',
      database: 'cloud-firestore',
      firestoreReachable: probe.connected,
      firestoreRulesEnforced: probe.rulesEnforced,
      sqliteActive: false,
      projectId: firebaseConfig.projectId,
    });
  });

  router.get('/system/integrations', async (_req, res) => {
    const probe = await probeFirestoreConnection();
    const paidIntegrationsEnabled = process.env.ENABLE_PAID_INTEGRATIONS === 'true';
    const smsAlertsConfigured =
      paidIntegrationsEnabled &&
      Boolean(
        process.env.TWILIO_ACCOUNT_SID &&
          process.env.TWILIO_AUTH_TOKEN &&
          process.env.TWILIO_FROM_PHONE
      );
    const emailAlertsConfigured =
      paidIntegrationsEnabled &&
      Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

    res.json({
      backendMode: 'firebase',
      nodeApiReady: true,
      sqliteDatabaseReady: false,
      firebaseClientConfigured: true,
      firestoreReachable: probe.connected,
      firebaseProjectId: firebaseConfig.projectId,
      firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
      paidIntegrationsEnabled,
      smsAlertsConfigured,
      emailAlertsConfigured,
      firestoreRulesIncluded: true,
    });
  });

  router.post(
    '/system/verify-firestore',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const started = Date.now();

        const existing = await getFirestoreDoc<UserProfile>('users', uid, idToken);
        if (!existing) {
          res.status(404).json({
            error: 'Complete your user profile onboarding first so your Firestore document exists.',
          });
          return;
        }

        await updateFirestoreDoc<UserProfile>(
          'users',
          uid,
          { fullName: existing.fullName },
          idToken
        );
        const readBack = await getFirestoreDoc<UserProfile>('users', uid, idToken);
        if (!readBack) {
          res.status(500).json({ error: 'Firestore write succeeded but read-back returned empty.' });
          return;
        }

        res.json({
          verified: true,
          projectId: firebaseConfig.projectId,
          databaseId: firebaseConfig.firestoreDatabaseId,
          userId: readBack.id,
          latencyMs: Date.now() - started,
        });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Firebase Auth User Onboarding & Profile Endpoints
  // ---------------------------------------------------------------------------
  router.get('/auth/me', requireFirebaseAuth, async (req: FirebaseAuthenticatedRequest, res) => {
    try {
      const userDoc = await getFirestoreDoc<UserProfile>(
        'users',
        req.firebaseUid!,
        req.firebaseIdToken!
      );
      res.json({ user: userDoc, needsOnboarding: !userDoc });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  router.post(
    '/auth/onboard',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;

        const existing = await getFirestoreDoc<UserProfile>('users', uid, idToken);
        if (existing) {
          res.json({ user: existing });
          return;
        }

        const parsed = onboardSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data' });
          return;
        }

        const d = parsed.data;
        const now = new Date().toISOString();
        const email = req.firebaseEmail || `${uid}@firebase.user`;

        let careCodeDoc: CareCodeDoc | null = null;
        if (d.role !== 'elderly' && d.careCode) {
          careCodeDoc = await getFirestoreDoc<CareCodeDoc>(
            'care_codes',
            d.careCode.toUpperCase(),
            idToken
          );
          if (!careCodeDoc) {
            res.status(404).json({
              error: `No elderly profile found with Care Code "${d.careCode.toUpperCase()}". Leave blank to link later.`,
            });
            return;
          }
        }

        const careCode = d.role === 'elderly' ? await generateUniqueCareCode(idToken) : null;

        const userProfile: UserProfile = {
          id: uid,
          fullName: d.fullName,
          email,
          role: d.role,
          phone: d.phone,
          dateOfBirth: d.dateOfBirth,
          bloodGroup: d.bloodGroup,
          medicalSummary: d.medicalSummary,
          careCode,
          createdAt: now,
        };

        await createFirestoreDoc('users', userProfile as unknown as Record<string, unknown>, idToken, uid);

        if (d.role === 'elderly' && careCode) {
          const seniorProfile: ElderlyProfileDoc = {
            id: uid,
            ownerUid: uid,
            fullName: d.fullName,
            email,
            phone: d.phone,
            dateOfBirth: d.dateOfBirth,
            bloodGroup: d.bloodGroup,
            medicalSummary: d.medicalSummary,
            careCode,
            createdAt: now,
            updatedAt: now,
          };
          await createFirestoreDoc(
            'elderly_profiles',
            seniorProfile as unknown as Record<string, unknown>,
            idToken,
            uid
          );
          await createFirestoreDoc(
            'care_codes',
            {
              careCode,
              seniorId: uid,
              seniorName: d.fullName,
              createdAt: now,
            },
            idToken,
            careCode
          );

          if (d.includeStarterPlan) {
            await seedStarterCarePlanFirestore(uid, uid, idToken);
          }
        }

        if (careCodeDoc && (d.role === 'family' || d.role === 'caregiver')) {
          const rel = d.relationship || (d.role === 'family' ? 'Family Member' : 'Caregiver');
          const linkId = `${careCodeDoc.seniorId}_${uid}`;
          await createFirestoreDoc(
            'caregivers',
            {
              seniorId: careCodeDoc.seniorId,
              memberId: uid,
              memberName: d.fullName,
              memberEmail: email,
              memberPhone: d.phone,
              memberRole: d.role,
              relationship: rel,
              createdAt: now,
            },
            idToken,
            linkId
          );

          await notifyCareCircle({
            seniorId: careCodeDoc.seniorId,
            category: 'care_circle',
            title: 'New Care Circle Member Linked',
            message: `${d.fullName} (${rel}) joined ${careCodeDoc.seniorName}'s care circle.`,
            idToken,
            includeSenior: true,
          });
        }

        res.status(201).json({ user: userProfile });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.put(
    '/auth/profile',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = profileUpdateSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile' });
          return;
        }
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const d = parsed.data;

        const updatedUser = await updateFirestoreDoc<UserProfile>(
          'users',
          uid,
          {
            fullName: d.fullName,
            phone: d.phone,
            dateOfBirth: d.dateOfBirth,
            bloodGroup: d.bloodGroup,
            medicalSummary: d.medicalSummary,
          },
          idToken
        );

        if (updatedUser.role === 'elderly') {
          await updateFirestoreDoc<ElderlyProfileDoc>(
            'elderly_profiles',
            uid,
            {
              fullName: d.fullName,
              phone: d.phone,
              dateOfBirth: d.dateOfBirth,
              bloodGroup: d.bloodGroup,
              medicalSummary: d.medicalSummary,
              updatedAt: new Date().toISOString(),
            },
            idToken
          ).catch(() => {});
        }

        res.json({ user: updatedUser });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Care Circle & Elderly Profiles
  // ---------------------------------------------------------------------------
  router.get('/care-circle', requireFirebaseAuth, async (req: FirebaseAuthenticatedRequest, res) => {
    try {
      const uid = req.firebaseUid!;
      const idToken = req.firebaseIdToken!;
      const user = await getFirestoreDoc<UserProfile>('users', uid, idToken);
      if (!user) {
        res.status(404).json({ error: 'User profile not onboarded.' });
        return;
      }

      if (user.role === 'elderly') {
        const links = await queryFirestoreCollection<CaregiverLinkDoc>(
          'caregivers',
          'seniorId',
          uid,
          idToken
        );
        const careTeam: CareTeamMember[] = links.map((l) => ({
          linkId: l.id,
          memberId: l.memberId,
          fullName: l.memberName,
          email: l.memberEmail || '',
          phone: l.memberPhone || '',
          role: l.memberRole,
          relationship: l.relationship,
          linkedAt: l.createdAt,
        }));
        res.json({
          linkedSeniors: [{ ...user, relationship: 'Self', linkedAt: user.createdAt }],
          careTeam,
        });
        return;
      }

      const links = await queryFirestoreCollection<CaregiverLinkDoc>(
        'caregivers',
        'memberId',
        uid,
        idToken
      );

      const seniorDocs = await Promise.all(
        links.map(async (link) => {
          const senior = await getFirestoreDoc<ElderlyProfileDoc>(
            'elderly_profiles',
            link.seniorId,
            idToken
          );
          if (!senior) return null;
          return {
            ...toUserProfileFromSenior(senior),
            relationship: link.relationship,
            linkedAt: link.createdAt,
          } as LinkedSenior;
        })
      );

      res.json({
        linkedSeniors: seniorDocs.filter((s): s is LinkedSenior => Boolean(s)),
        careTeam: [],
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  router.post(
    '/care-circle/link',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const user = await getFirestoreDoc<UserProfile>('users', uid, idToken);
        if (!user || user.role === 'elderly') {
          res.status(403).json({
            error: 'Elderly accounts share their Care Code with family or caregivers.',
          });
          return;
        }

        const parsed = linkSeniorSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid care code' });
          return;
        }

        const code = parsed.data.careCode.toUpperCase();
        const codeIndex = await getFirestoreDoc<CareCodeDoc>('care_codes', code, idToken);
        if (!codeIndex) {
          res.status(404).json({ error: `No senior found with Care Code "${code}".` });
          return;
        }

        const linkId = `${codeIndex.seniorId}_${uid}`;
        const existingLink = await getFirestoreDoc<CaregiverLinkDoc>('caregivers', linkId, idToken);
        if (existingLink) {
          res.status(409).json({ error: 'You are already linked to this senior.' });
          return;
        }

        const now = new Date().toISOString();
        await createFirestoreDoc(
          'caregivers',
          {
            seniorId: codeIndex.seniorId,
            memberId: uid,
            memberName: user.fullName,
            memberEmail: user.email,
            memberPhone: user.phone,
            memberRole: user.role,
            relationship: parsed.data.relationship,
            createdAt: now,
          },
          idToken,
          linkId
        );

        const seniorDoc = await getFirestoreDoc<ElderlyProfileDoc>(
          'elderly_profiles',
          codeIndex.seniorId,
          idToken
        );

        await notifyCareCircle({
          seniorId: codeIndex.seniorId,
          category: 'care_circle',
          title: 'Care Member Connected',
          message: `${user.fullName} (${parsed.data.relationship}) is now connected to ${codeIndex.seniorName}'s dashboard.`,
          idToken,
          includeSenior: true,
        });

        res.status(201).json({
          senior: {
            ...(seniorDoc ? toUserProfileFromSenior(seniorDoc) : {
              id: codeIndex.seniorId,
              fullName: codeIndex.seniorName,
              email: '',
              role: 'elderly' as UserRole,
              phone: '',
              dateOfBirth: '',
              bloodGroup: '',
              medicalSummary: '',
              careCode: code,
              createdAt: now,
            }),
            relationship: parsed.data.relationship,
            linkedAt: now,
          },
        });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.post(
    '/care-circle/create-senior',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const user = await getFirestoreDoc<UserProfile>('users', uid, idToken);
        if (!user || user.role === 'elderly') {
          res.status(403).json({
            error: 'Only family members or caregivers can register a managed senior profile.',
          });
          return;
        }

        const parsed = createManagedSeniorSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid senior details' });
          return;
        }

        const d = parsed.data;
        const seniorId = `senior_${crypto.randomUUID()}`;
        const careCode = await generateUniqueCareCode(idToken);
        const now = new Date().toISOString();

        const seniorProfile: ElderlyProfileDoc = {
          id: seniorId,
          ownerUid: uid,
          fullName: d.fullName,
          email: '',
          phone: d.phone,
          dateOfBirth: d.dateOfBirth,
          bloodGroup: d.bloodGroup,
          medicalSummary: d.medicalSummary,
          careCode,
          createdAt: now,
          updatedAt: now,
        };

        await createFirestoreDoc(
          'elderly_profiles',
          seniorProfile as unknown as Record<string, unknown>,
          idToken,
          seniorId
        );

        await createFirestoreDoc(
          'care_codes',
          {
            careCode,
            seniorId,
            seniorName: d.fullName,
            createdAt: now,
          },
          idToken,
          careCode
        );

        const linkId = `${seniorId}_${uid}`;
        await createFirestoreDoc(
          'caregivers',
          {
            seniorId,
            memberId: uid,
            memberName: user.fullName,
            memberEmail: user.email,
            memberPhone: user.phone,
            memberRole: user.role,
            relationship: d.relationship,
            createdAt: now,
          },
          idToken,
          linkId
        );

        if (d.includeStarterPlan) {
          await seedStarterCarePlanFirestore(seniorId, uid, idToken);
        }

        res.status(201).json({
          senior: {
            ...toUserProfileFromSenior(seniorProfile),
            relationship: d.relationship,
            linkedAt: now,
          },
        });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.delete(
    '/care-circle/links/:linkId',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        await deleteFirestoreDoc('caregivers', String(req.params.linkId), req.firebaseIdToken!);
        res.json({ deleted: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Full Dashboard Bundle (All Collections Queried From Cloud Firestore)
  // ---------------------------------------------------------------------------
  router.get(
    '/dashboard/:seniorId',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const seniorId = String(req.params.seniorId);

        const seniorDoc = await getFirestoreDoc<ElderlyProfileDoc>(
          'elderly_profiles',
          seniorId,
          idToken
        );
        if (!seniorDoc) {
          res.status(404).json({ error: 'Senior profile not found.' });
          return;
        }

        const [links, medicines, appointments, healthRecords, emergencyContacts, sosAlerts, notifications] =
          await Promise.all([
            queryFirestoreCollection<CaregiverLinkDoc>('caregivers', 'seniorId', seniorId, idToken),
            queryFirestoreCollection<Medicine>('medicines', 'seniorId', seniorId, idToken),
            queryFirestoreCollection<Appointment>('appointments', 'seniorId', seniorId, idToken),
            queryFirestoreCollection<HealthRecord>('health_records', 'seniorId', seniorId, idToken),
            queryFirestoreCollection<EmergencyContact>(
              'emergency_contacts',
              'seniorId',
              seniorId,
              idToken
            ),
            queryFirestoreCollection<SosAlert>('sos_alerts', 'seniorId', seniorId, idToken),
            queryFirestoreCollection<NotificationItem>(
              'notifications',
              'recipientId',
              uid,
              idToken,
              80
            ),
          ]);

        medicines.sort((a, b) => a.scheduleTime.localeCompare(b.scheduleTime));
        appointments.sort((a, b) =>
          `${a.appointmentDate} ${a.appointmentTime}`.localeCompare(
            `${b.appointmentDate} ${b.appointmentTime}`
          )
        );
        healthRecords.sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
        emergencyContacts.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
        sosAlerts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        res.json({
          senior: toUserProfileFromSenior(seniorDoc),
          careTeam: links.map((l) => ({
            linkId: l.id,
            memberId: l.memberId,
            fullName: l.memberName,
            email: l.memberEmail || '',
            phone: l.memberPhone || '',
            role: l.memberRole,
            relationship: l.relationship,
            linkedAt: l.createdAt,
          })),
          medicines,
          appointments,
          healthRecords,
          emergencyContacts,
          sosAlerts,
          notifications,
        });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Medicines CRUD
  // ---------------------------------------------------------------------------
  router.get('/medicines', requireFirebaseAuth, async (req: FirebaseAuthenticatedRequest, res) => {
    try {
      const seniorId = String(req.query.seniorId || req.firebaseUid!);
      const medicines = await queryFirestoreCollection<Medicine>(
        'medicines',
        'seniorId',
        seniorId,
        req.firebaseIdToken!
      );
      medicines.sort((a, b) => a.scheduleTime.localeCompare(b.scheduleTime));
      res.json({ medicines });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  router.post('/medicines', requireFirebaseAuth, async (req: FirebaseAuthenticatedRequest, res) => {
    try {
      const parsed = medicineSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid medicine data' });
        return;
      }
      const d = parsed.data;
      const uid = req.firebaseUid!;
      const idToken = req.firebaseIdToken!;
      const now = new Date().toISOString();
      const userDoc = await getFirestoreDoc<UserProfile>('users', uid, idToken);

      const medicine = await createFirestoreDoc<Omit<Medicine, 'id'>>(
        'medicines',
        {
          seniorId: d.seniorId,
          name: d.name,
          dosage: d.dosage,
          frequency: d.frequency,
          scheduleTime: d.scheduleTime,
          timeOfDay: d.timeOfDay,
          instructions: d.instructions,
          prescribedBy: d.prescribedBy,
          status: d.status,
          lastTakenAt: d.status === 'taken' ? now : null,
          createdBy: uid,
          updatedAt: now,
        },
        idToken
      );

      await notifyCareCircle({
        seniorId: d.seniorId,
        category: 'medicine',
        title: `Medicine Scheduled: ${d.name}`,
        message: `${d.name} (${d.dosage}) scheduled for ${d.scheduleTime} (${d.timeOfDay}) by ${
          userDoc?.fullName || 'Care Member'
        }.`,
        idToken,
        excludeUid: uid,
      });

      res.status(201).json({ medicine });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  router.put('/medicines/:id', requireFirebaseAuth, async (req: FirebaseAuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const idToken = req.firebaseIdToken!;
      const existing = await getFirestoreDoc<Medicine>('medicines', id, idToken);
      if (!existing) {
        res.status(404).json({ error: 'Medicine not found.' });
        return;
      }
      const parsed = medicineSchema.safeParse({ ...req.body, seniorId: existing.seniorId });
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid medicine data' });
        return;
      }
      const d = parsed.data;
      const now = new Date().toISOString();

      const medicine = await updateFirestoreDoc<Medicine>(
        'medicines',
        id,
        {
          name: d.name,
          dosage: d.dosage,
          frequency: d.frequency,
          scheduleTime: d.scheduleTime,
          timeOfDay: d.timeOfDay,
          instructions: d.instructions,
          prescribedBy: d.prescribedBy,
          status: d.status,
          lastTakenAt: d.status === 'taken' ? now : existing.lastTakenAt,
          updatedAt: now,
        },
        idToken
      );
      res.json({ medicine });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  router.patch(
    '/medicines/:id/status',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = z.object({ status: z.enum(['pending', 'taken', 'missed']) }).safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid status.' });
          return;
        }
        const id = String(req.params.id);
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const existing = await getFirestoreDoc<Medicine>('medicines', id, idToken);
        if (!existing) {
          res.status(404).json({ error: 'Medicine not found.' });
          return;
        }
        const now = new Date().toISOString();
        const medicine = await updateFirestoreDoc<Medicine>(
          'medicines',
          id,
          {
            status: parsed.data.status,
            lastTakenAt: parsed.data.status === 'taken' ? now : existing.lastTakenAt,
            updatedAt: now,
          },
          idToken
        );

        if (parsed.data.status === 'missed' || parsed.data.status === 'taken') {
          const userDoc = await getFirestoreDoc<UserProfile>('users', uid, idToken);
          await notifyCareCircle({
            seniorId: existing.seniorId,
            category: 'medicine',
            title:
              parsed.data.status === 'missed'
                ? `Missed Dose: ${existing.name}`
                : `Dose Taken: ${existing.name}`,
            message: `${existing.name} (${existing.dosage}) marked as ${parsed.data.status} by ${
              userDoc?.fullName || 'Care Member'
            }.`,
            idToken,
            excludeUid: uid,
          });
        }

        res.json({ medicine });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.delete(
    '/medicines/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        await deleteFirestoreDoc('medicines', String(req.params.id), req.firebaseIdToken!);
        res.json({ deleted: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Appointments CRUD
  // ---------------------------------------------------------------------------
  router.get(
    '/appointments',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const seniorId = String(req.query.seniorId || req.firebaseUid!);
        const appointments = await queryFirestoreCollection<Appointment>(
          'appointments',
          'seniorId',
          seniorId,
          req.firebaseIdToken!
        );
        appointments.sort((a, b) =>
          `${a.appointmentDate} ${a.appointmentTime}`.localeCompare(
            `${b.appointmentDate} ${b.appointmentTime}`
          )
        );
        res.json({ appointments });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.post(
    '/appointments',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = appointmentSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid appointment' });
          return;
        }
        const d = parsed.data;
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const now = new Date().toISOString();
        const tz = normalizeTimeZone(d.timezone);
        const reminderScheduledAt = computeReminderScheduledAt(
          d.appointmentDate,
          d.appointmentTime,
          tz,
          d.reminderEnabled,
          d.reminderMinutesBefore
        );

        const appointment = await createFirestoreDoc<Omit<Appointment, 'id'>>(
          'appointments',
          {
            seniorId: d.seniorId,
            title: d.title,
            doctorName: d.doctorName,
            specialty: d.specialty,
            clinicName: d.clinicName,
            appointmentDate: d.appointmentDate,
            appointmentTime: d.appointmentTime,
            status: d.status,
            notes: d.notes,
            reminderEnabled: d.reminderEnabled,
            reminderMinutesBefore: d.reminderMinutesBefore,
            timezone: tz,
            reminderScheduledAt,
            createdBy: uid,
            updatedAt: now,
          },
          idToken
        );

        await notifyCareCircle({
          seniorId: d.seniorId,
          category: 'appointment',
          title: `Appointment Booked: ${d.title}`,
          message: `${d.doctorName} on ${d.appointmentDate} at ${d.appointmentTime}${
            d.clinicName ? ` (${d.clinicName})` : ''
          }${d.reminderEnabled ? ` · Reminder ${d.reminderMinutesBefore}m prior (${tz})` : ''}.`,
          idToken,
          excludeUid: uid,
        });

        res.status(201).json({ appointment });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.put(
    '/appointments/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const id = String(req.params.id);
        const idToken = req.firebaseIdToken!;
        const existing = await getFirestoreDoc<Appointment>('appointments', id, idToken);
        if (!existing) {
          res.status(404).json({ error: 'Appointment not found.' });
          return;
        }
        const parsed = appointmentSchema.safeParse({ ...req.body, seniorId: existing.seniorId });
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid appointment' });
          return;
        }
        const d = parsed.data;
        const tz = normalizeTimeZone(d.timezone);
        const reminderScheduledAt = computeReminderScheduledAt(
          d.appointmentDate,
          d.appointmentTime,
          tz,
          d.reminderEnabled,
          d.reminderMinutesBefore
        );
        const appointment = await updateFirestoreDoc<Appointment>(
          'appointments',
          id,
          {
            title: d.title,
            doctorName: d.doctorName,
            specialty: d.specialty,
            clinicName: d.clinicName,
            appointmentDate: d.appointmentDate,
            appointmentTime: d.appointmentTime,
            status: d.status,
            notes: d.notes,
            reminderEnabled: d.reminderEnabled,
            reminderMinutesBefore: d.reminderMinutesBefore,
            timezone: tz,
            reminderScheduledAt,
            updatedAt: new Date().toISOString(),
          },
          idToken
        );
        res.json({ appointment });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.patch(
    '/appointments/:id/status',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = z
          .object({ status: z.enum(['scheduled', 'completed', 'cancelled']) })
          .safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid status.' });
          return;
        }
        const appointment = await updateFirestoreDoc<Appointment>(
          'appointments',
          String(req.params.id),
          { status: parsed.data.status, updatedAt: new Date().toISOString() },
          req.firebaseIdToken!
        );
        res.json({ appointment });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.delete(
    '/appointments/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        await deleteFirestoreDoc('appointments', String(req.params.id), req.firebaseIdToken!);
        res.json({ deleted: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Health Records CRUD
  // ---------------------------------------------------------------------------
  router.get(
    '/health-records',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const seniorId = String(req.query.seniorId || req.firebaseUid!);
        const healthRecords = await queryFirestoreCollection<HealthRecord>(
          'health_records',
          'seniorId',
          seniorId,
          req.firebaseIdToken!
        );
        healthRecords.sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
        res.json({ healthRecords });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.post(
    '/health-records',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = healthRecordSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid health record' });
          return;
        }
        const d = parsed.data;
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const now = new Date().toISOString();

        const healthRecord = await createFirestoreDoc<Omit<HealthRecord, 'id'>>(
          'health_records',
          {
            seniorId: d.seniorId,
            recordType: d.recordType,
            title: d.title,
            recordedDate: d.recordedDate,
            systolicBp: d.systolicBp,
            diastolicBp: d.diastolicBp,
            heartRate: d.heartRate,
            bloodSugar: d.bloodSugar,
            oxygenLevel: d.oxygenLevel,
            temperatureC: d.temperatureC,
            doctorName: d.doctorName,
            notes: d.notes,
            createdBy: uid,
            updatedAt: now,
          },
          idToken
        );

        const warnings: string[] = [];
        if (d.systolicBp && d.systolicBp >= 140) warnings.push(`High systolic BP (${d.systolicBp} mmHg)`);
        if (d.diastolicBp && d.diastolicBp >= 90) warnings.push(`High diastolic BP (${d.diastolicBp} mmHg)`);
        if (d.oxygenLevel && d.oxygenLevel < 94) warnings.push(`Low SpO2 (${d.oxygenLevel}%)`);
        if (d.bloodSugar && d.bloodSugar >= 200) warnings.push(`Elevated blood sugar (${d.bloodSugar} mg/dL)`);

        if (warnings.length > 0) {
          const userDoc = await getFirestoreDoc<UserProfile>('users', uid, idToken);
          await notifyCareCircle({
            seniorId: d.seniorId,
            category: 'health',
            title: 'Vital Reading Needs Attention',
            message: `${d.title}: ${warnings.join(', ')}. Logged by ${
              userDoc?.fullName || 'Care Member'
            }.`,
            idToken,
            includeSenior: true,
          });
        }

        res.status(201).json({ healthRecord });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.put(
    '/health-records/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const id = String(req.params.id);
        const idToken = req.firebaseIdToken!;
        const existing = await getFirestoreDoc<HealthRecord>('health_records', id, idToken);
        if (!existing) {
          res.status(404).json({ error: 'Health record not found.' });
          return;
        }
        const parsed = healthRecordSchema.safeParse({ ...req.body, seniorId: existing.seniorId });
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid health record' });
          return;
        }
        const d = parsed.data;
        const healthRecord = await updateFirestoreDoc<HealthRecord>(
          'health_records',
          id,
          {
            recordType: d.recordType,
            title: d.title,
            recordedDate: d.recordedDate,
            systolicBp: d.systolicBp,
            diastolicBp: d.diastolicBp,
            heartRate: d.heartRate,
            bloodSugar: d.bloodSugar,
            oxygenLevel: d.oxygenLevel,
            temperatureC: d.temperatureC,
            doctorName: d.doctorName,
            notes: d.notes,
            updatedAt: new Date().toISOString(),
          },
          idToken
        );
        res.json({ healthRecord });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.delete(
    '/health-records/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        await deleteFirestoreDoc('health_records', String(req.params.id), req.firebaseIdToken!);
        res.json({ deleted: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Emergency Contacts CRUD
  // ---------------------------------------------------------------------------
  router.get(
    '/emergency-contacts',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const seniorId = String(req.query.seniorId || req.firebaseUid!);
        const contacts = await queryFirestoreCollection<EmergencyContact>(
          'emergency_contacts',
          'seniorId',
          seniorId,
          req.firebaseIdToken!
        );
        contacts.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
        res.json({ contacts });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.post(
    '/emergency-contacts',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = emergencyContactSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid contact' });
          return;
        }
        const d = parsed.data;
        const idToken = req.firebaseIdToken!;
        const now = new Date().toISOString();

        if (d.isPrimary) {
          const existingContacts = await queryFirestoreCollection<EmergencyContact>(
            'emergency_contacts',
            'seniorId',
            d.seniorId,
            idToken
          );
          await Promise.all(
            existingContacts
              .filter((c) => c.isPrimary)
              .map((c) =>
                updateFirestoreDoc(
                  'emergency_contacts',
                  c.id,
                  { isPrimary: false, updatedAt: now },
                  idToken
                )
              )
          );
        }

        const contact = await createFirestoreDoc<Omit<EmergencyContact, 'id'>>(
          'emergency_contacts',
          {
            seniorId: d.seniorId,
            name: d.name,
            relationship: d.relationship,
            phone: d.phone,
            email: d.email,
            isPrimary: d.isPrimary,
            notes: d.notes,
            updatedAt: now,
          },
          idToken
        );

        res.status(201).json({ contact });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.put(
    '/emergency-contacts/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const id = String(req.params.id);
        const idToken = req.firebaseIdToken!;
        const existing = await getFirestoreDoc<EmergencyContact>('emergency_contacts', id, idToken);
        if (!existing) {
          res.status(404).json({ error: 'Emergency contact not found.' });
          return;
        }
        const parsed = emergencyContactSchema.safeParse({ ...req.body, seniorId: existing.seniorId });
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid contact' });
          return;
        }
        const d = parsed.data;
        const now = new Date().toISOString();

        if (d.isPrimary) {
          const allContacts = await queryFirestoreCollection<EmergencyContact>(
            'emergency_contacts',
            'seniorId',
            existing.seniorId,
            idToken
          );
          await Promise.all(
            allContacts
              .filter((c) => c.id !== id && c.isPrimary)
              .map((c) =>
                updateFirestoreDoc(
                  'emergency_contacts',
                  c.id,
                  { isPrimary: false, updatedAt: now },
                  idToken
                )
              )
          );
        }

        const contact = await updateFirestoreDoc<EmergencyContact>(
          'emergency_contacts',
          id,
          {
            name: d.name,
            relationship: d.relationship,
            phone: d.phone,
            email: d.email,
            isPrimary: d.isPrimary,
            notes: d.notes,
            updatedAt: now,
          },
          idToken
        );

        res.json({ contact });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.delete(
    '/emergency-contacts/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        await deleteFirestoreDoc('emergency_contacts', String(req.params.id), req.firebaseIdToken!);
        res.json({ deleted: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // SOS Alert Management
  // ---------------------------------------------------------------------------
  router.get('/sos-alerts', requireFirebaseAuth, async (req: FirebaseAuthenticatedRequest, res) => {
    try {
      const seniorId = String(req.query.seniorId || req.firebaseUid!);
      const alerts = await queryFirestoreCollection<SosAlert>(
        'sos_alerts',
        'seniorId',
        seniorId,
        req.firebaseIdToken!
      );
      alerts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      res.json({ alerts });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  router.post(
    '/sos-alerts',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = sosCreateSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid SOS alert' });
          return;
        }
        const d = parsed.data;
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const now = new Date().toISOString();

        const [userDoc, seniorDoc] = await Promise.all([
          getFirestoreDoc<UserProfile>('users', uid, idToken),
          getFirestoreDoc<ElderlyProfileDoc>('elderly_profiles', d.seniorId, idToken),
        ]);

        if (!seniorDoc) {
          res.status(404).json({ error: 'Senior profile not found.' });
          return;
        }

        const triggeredByName = userDoc?.fullName || req.firebaseName || 'Care Member';

        const alert = await createFirestoreDoc<Omit<SosAlert, 'id'>>(
          'sos_alerts',
          {
            seniorId: d.seniorId,
            seniorName: seniorDoc.fullName,
            triggeredById: uid,
            triggeredByName,
            severity: d.severity,
            message: d.message,
            location: d.location,
            status: 'active',
            responderName: null,
            resolutionNotes: null,
            calledContactName: d.calledContactName ?? null,
            calledContactPhone: d.calledContactPhone ?? null,
            callConfirmed: Boolean(d.callConfirmed),
            callConfirmedAt: d.callConfirmed ? now : null,
            createdAt: now,
            updatedAt: now,
          },
          idToken
        );

        const notifiedRecipientCount = await notifyCareCircle({
          seniorId: d.seniorId,
          category: 'sos',
          title: `SOS Alert (${d.severity.toUpperCase()}): ${seniorDoc.fullName}`,
          message: `${d.message} — Location: ${d.location || 'Not specified'}. Triggered by ${triggeredByName}.${
            d.calledContactPhone
              ? d.callConfirmed
                ? ` Emergency call confirmed to ${d.calledContactName || d.calledContactPhone}.`
                : ` Dialer opened for ${d.calledContactName || d.calledContactPhone} (call not yet confirmed).`
              : ''
          }`,
          idToken,
          includeSenior: true,
        });

        res.status(201).json({
          alert,
          notifiedRecipientCount,
          externalSmsSent: false,
          externalEmailSent: false,
        });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.patch(
    '/sos-alerts/:id/call-confirmation',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = sosCallConfirmSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid call confirmation' });
          return;
        }
        const id = String(req.params.id);
        const idToken = req.firebaseIdToken!;
        const now = new Date().toISOString();

        const alert = await updateFirestoreDoc<SosAlert>(
          'sos_alerts',
          id,
          {
            calledContactName: parsed.data.calledContactName,
            calledContactPhone: parsed.data.calledContactPhone,
            callConfirmed: parsed.data.callConfirmed,
            callConfirmedAt: parsed.data.callConfirmed ? now : null,
            updatedAt: now,
          },
          idToken
        );

        if (parsed.data.callConfirmed) {
          await notifyCareCircle({
            seniorId: alert.seniorId,
            category: 'sos',
            title: 'Emergency Call Confirmed',
            message: `Caller confirmed placing emergency phone call to ${parsed.data.calledContactName} (${parsed.data.calledContactPhone}).`,
            idToken,
            includeSenior: true,
          });
        }

        res.json({ alert });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.patch(
    '/sos-alerts/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = sosUpdateSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid SOS update' });
          return;
        }
        const id = String(req.params.id);
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const userDoc = await getFirestoreDoc<UserProfile>('users', uid, idToken);
        const responderName = userDoc?.fullName || 'Care Responder';

        const alert = await updateFirestoreDoc<SosAlert>(
          'sos_alerts',
          id,
          {
            status: parsed.data.status,
            responderName,
            resolutionNotes: parsed.data.resolutionNotes || null,
            updatedAt: new Date().toISOString(),
          },
          idToken
        );

        await notifyCareCircle({
          seniorId: alert.seniorId,
          category: 'sos',
          title: `SOS Alert ${parsed.data.status === 'resolved' ? 'Resolved' : 'Acknowledged'}`,
          message: `${responderName} marked the SOS alert as ${parsed.data.status}.${
            parsed.data.resolutionNotes ? ` Note: ${parsed.data.resolutionNotes}` : ''
          }`,
          idToken,
          includeSenior: true,
        });

        res.json({ alert });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.delete(
    '/sos-alerts/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        await deleteFirestoreDoc('sos_alerts', String(req.params.id), req.firebaseIdToken!);
        res.json({ deleted: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------------------
  router.get(
    '/notifications',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const notifications = await queryFirestoreCollection<NotificationItem>(
          'notifications',
          'recipientId',
          req.firebaseUid!,
          req.firebaseIdToken!,
          80
        );
        notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        res.json({ notifications });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.post(
    '/notifications',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const parsed = careNoteSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid notification' });
          return;
        }
        const uid = req.firebaseUid!;
        const idToken = req.firebaseIdToken!;
        const userDoc = await getFirestoreDoc<UserProfile>('users', uid, idToken);

        await notifyCareCircle({
          seniorId: parsed.data.seniorId,
          category: 'care_circle',
          title: parsed.data.title,
          message: `${parsed.data.message} — Sent by ${userDoc?.fullName || 'Care Member'}`,
          idToken,
          includeSenior: true,
        });
        res.status(201).json({ sent: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.patch(
    '/notifications/read-all',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const idToken = req.firebaseIdToken!;
        const items = await queryFirestoreCollection<NotificationItem>(
          'notifications',
          'recipientId',
          req.firebaseUid!,
          idToken,
          80
        );
        await Promise.all(
          items
            .filter((n) => !n.isRead)
            .map((n) => updateFirestoreDoc('notifications', n.id, { isRead: true }, idToken))
        );
        res.json({ updated: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.patch(
    '/notifications/:id/read',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        await updateFirestoreDoc(
          'notifications',
          String(req.params.id),
          { isRead: true },
          req.firebaseIdToken!
        );
        res.json({ updated: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  router.delete(
    '/notifications/:id',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        await deleteFirestoreDoc('notifications', String(req.params.id), req.firebaseIdToken!);
        res.json({ deleted: true });
      } catch (err) {
        handleApiError(res, err);
      }
    }
  );

  return router;
}
