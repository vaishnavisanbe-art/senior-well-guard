import React, { useState } from 'react';
import {
  ArrowRight,
  Calendar,
  HeartPulse,
  PhoneCall,
  Pill,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { healthcareApi } from '../lib/api';
import { PWAInstallButton } from './PWAComponents';
import type { IntegrationStatus, UserProfile, UserRole } from '../types/healthcare';

interface LandingAndAuthProps {
  onAuthenticated: (user: UserProfile) => void;
  integrationStatus: IntegrationStatus | null;
  pendingOnboardingUser?: {
    suggestedName: string;
    suggestedEmail: string;
  } | null;
  onCancelPendingOnboarding?: () => Promise<void>;
}

const HERO_IMAGE = '/src/assets/images/hero_senior_care_1797322839927.jpg';
const ROLE_CARDS: Array<{
  role: UserRole;
  title: string;
  subtitle: string;
  image: string;
  points: string[];
}> = [
  {
    role: 'elderly',
    title: 'Elderly Dashboard',
    subtitle: 'Clear daily medication checklist, upcoming visits, and one-tap SOS dispatch.',
    image: '/src/assets/images/avatar_elderly_user_1797322839586.jpg',
    points: [
      'Large-target medicine check-off',
      'Instant SOS emergency dispatch',
      'Unique Care Code for family linking',
    ],
  },
  {
    role: 'family',
    title: 'Family Dashboard',
    subtitle: 'Monitor adherence, check vitals trends, and respond immediately to alerts.',
    image: '/src/assets/images/avatar_family_user_1797322838733.jpg',
    points: [
      'Live adherence and appointment view',
      'Acknowledge and resolve SOS alerts',
      'Send care updates directly to the circle',
    ],
  },
  {
    role: 'caregiver',
    title: 'Caregiver Dashboard',
    subtitle: 'Coordinate multiple seniors with clinical vital logs, schedules, and triage.',
    image: '/src/assets/images/avatar_caregiver_user_1797322838852.jpg',
    points: [
      'Multi-senior roster switcher',
      'Clinical vitals and threshold alerts',
      'SOS triage with resolution notes',
    ],
  },
];

const CORE_MODULES = [
  '01. Firebase Auth Role-Based Sign-In',
  '02. Elderly Care Dashboard',
  '03. Family Monitoring Dashboard',
  '04. Caregiver Clinical Dashboard',
  '05. Medicine Scheduling & Adherence',
  '06. Doctor Appointment Management',
  '07. Health Records & Vitals Trends',
  '08. Emergency Contact Directory',
  '09. SOS Alert Dispatch & Resolution',
  '10. Automated Care Circle Notifications',
];

export const LandingAndAuth: React.FC<LandingAndAuthProps> = ({
  onAuthenticated,
  integrationStatus,
  pendingOnboardingUser,
  onCancelPendingOnboarding,
}) => {
  const [authOpen, setAuthOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('register');
  const [onboardingStep, setOnboardingStep] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Form state
  const [fullName, setFullName] = useState(pendingOnboardingUser?.suggestedName || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('elderly');
  const [phone, setPhone] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [careCode, setCareCode] = useState('');
  const [relationship, setRelationship] = useState('');
  const [includeStarterPlan, setIncludeStarterPlan] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showOnboardingModal = Boolean(pendingOnboardingUser) || onboardingStep;

  const openAuthModal = (tab: 'login' | 'register', presetRole?: UserRole) => {
    setAuthTab(tab);
    setOnboardingStep(false);
    if (presetRole) {
      setRole(presetRole);
    }
    setError(null);
    setAuthOpen(true);
  };

  const handleGoogleAuth = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await healthcareApi.signInWithGoogle();
      if (res.user && !res.needsOnboarding) {
        onAuthenticated(res.user);
      } else {
        if (!fullName && res.suggestedName) {
          setFullName(res.suggestedName);
        }
        setOnboardingStep(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await healthcareApi.completeOnboarding({
        fullName: fullName || pendingOnboardingUser?.suggestedName || 'Care User',
        role,
        phone,
        bloodGroup,
        careCode,
        relationship,
        includeStarterPlan,
      });
      setOnboardingStep(false);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (authTab === 'login') {
        const res = await healthcareApi.login(email, password);
        if (res.user && !res.needsOnboarding) {
          onAuthenticated(res.user);
        } else {
          setOnboardingStep(true);
        }
      } else {
        const res = await healthcareApi.register({
          fullName,
          email,
          password,
          role,
          phone,
          bloodGroup,
          careCode,
          relationship,
          includeStarterPlan,
        });
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Authentication failed. Please check your details.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6FAF7] text-[#12261C] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F6FAF7]/95 backdrop-blur-sm border-b border-[#DCE6DF]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#overview"
            className="font-display text-lg font-bold tracking-tight text-[#12261C] whitespace-nowrap shrink-0"
          >
            Senior Well Guard
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4A6054]">
            <a href="#overview" className="hover:text-[#12261C] transition-colors whitespace-nowrap shrink-0">
              Overview
            </a>
            <a href="#roles" className="hover:text-[#12261C] transition-colors whitespace-nowrap shrink-0">
              Care Roles
            </a>
            <a href="#features" className="hover:text-[#12261C] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#setup" className="hover:text-[#12261C] transition-colors whitespace-nowrap shrink-0">
              Cloud Database
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      {/* Hero Split Section */}
      <main className="flex-1">
        <section id="overview" className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-wide text-[#12261C] leading-[1.22] mb-3 max-w-xl uppercase">
                ELDERLY CARE SYSTEM
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[#4A6054] leading-relaxed max-w-xl">
                Senior Well Guard unifies medication schedules, medical appointments, vital signs
                history, emergency contacts, and real-time SOS alerts in a shared Cloud Firestore
                database ready for both web and mobile apps.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => openAuthModal('register', 'elderly')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Create Account
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#12261C] bg-white hover:bg-[#EFF5F1] border border-[#C3D4C8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Sign In to Dashboard
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="w-full rounded-2xl overflow-hidden border border-[#DCE6DF] bg-[#EFF5F1] min-h-[300px] lg:min-h-[420px]">
                {!heroImgFailed ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Elderly woman and adult daughter sharing a warm morning conversation at a sunlit kitchen table"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-10 text-center bg-gradient-to-br from-[#E8F5EC] to-[#DCE6DF]">
                    <HeartPulse className="w-12 h-12 text-[#15803D] mb-3" />
                    <p className="font-display font-semibold text-[#12261C]">
                      Senior Well Guard Care Workspace
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-Width 4-Column Capability Strip below hero split */}
          <div className="mt-12 pt-8 border-t border-[#DCE6DF] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <div className="flex items-center gap-2 text-[#15803D] mb-2">
                <Pill className="w-4 h-4 shrink-0" />
                <span className="text-sm font-semibold text-[#12261C]">Medicine Schedules</span>
              </div>
              <p className="text-sm text-[#4A6054] leading-relaxed">
                Track morning, afternoon, evening, and night doses with real-time taken or missed
                logging.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-[#15803D] mb-2">
                <Calendar className="w-4 h-4 shrink-0" />
                <span className="text-sm font-semibold text-[#12261C]">Appointments</span>
              </div>
              <p className="text-sm text-[#4A6054] leading-relaxed">
                Manage specialist visits, clinic locations, and preparation notes across the care
                circle.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-[#15803D] mb-2">
                <HeartPulse className="w-4 h-4 shrink-0" />
                <span className="text-sm font-semibold text-[#12261C]">Vitals &amp; Health Records</span>
              </div>
              <p className="text-sm text-[#4A6054] leading-relaxed">
                Log blood pressure, heart rate, blood sugar, SpO2, lab reports, and allergies with
                automated alerts.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-[#DC2626] mb-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span className="text-sm font-semibold text-[#12261C]">SOS Alert Dispatch</span>
              </div>
              <p className="text-sm text-[#4A6054] leading-relaxed">
                One-tap emergency SOS triggers instant care circle notifications and tracks
                acknowledgement to resolution.
              </p>
            </div>
          </div>
        </section>

        {/* Three Dedicated Care Roles */}
        <section id="roles" className="bg-white border-y border-[#DCE6DF] py-16 lg:py-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#12261C]">
                Three purpose-built dashboards connected by Care Code
              </h2>
              <p className="mt-3 text-base text-[#4A6054]">
                Every senior account receives a unique Care Code (such as SWG-4829). Family members
                and caregivers link securely to view and manage authorized Cloud Firestore records.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
              {ROLE_CARDS.map((card) => (
                <div
                  key={card.role}
                  className="bg-[#F6FAF7] border border-[#DCE6DF] rounded-xl p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-4 mb-5">
                      <img
                        src={card.image}
                        alt={card.title}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-full object-cover border border-[#DCE6DF] shrink-0"
                      />
                      <div>
                        <h3 className="font-display text-lg font-semibold text-[#12261C]">
                          {card.title}
                        </h3>
                        <p className="text-xs text-[#667C70] capitalize">{card.role} account</p>
                      </div>
                    </div>
                    <p className="text-sm text-[#4A6054] leading-relaxed">{card.subtitle}</p>
                    <ul className="mt-4 space-y-2 text-sm text-[#12261C]">
                      {card.points.map((pt) => (
                        <li key={pt} className="flex items-start gap-2">
                          <span className="text-[#15803D] font-bold" aria-hidden="true">
                            ·
                          </span>
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => openAuthModal('register', card.role)}
                    className="mt-6 w-full py-2.5 px-4 text-sm font-semibold text-[#15803D] bg-white hover:bg-[#E8F5EC] border border-[#C3D4C8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Register as {card.role.charAt(0).toUpperCase() + card.role.slice(1)}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Complete 10-Module Architecture */}
        <section id="features" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#12261C]">
                Complete full-stack CRUD synced to Cloud Firestore
              </h2>
              <p className="mt-3 text-base text-[#4A6054] leading-relaxed">
                Every record can be added, viewed, edited, and deleted through Express.js API
                routes verified with Firebase ID tokens and guarded by Cloud Firestore security rules.
              </p>
              <div className="mt-6 pt-6 border-t border-[#DCE6DF] space-y-3 text-sm text-[#4A6054]">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#15803D] shrink-0" />
                  <span>Firebase Auth ID token verification on every Express route</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <PhoneCall className="w-4 h-4 text-[#15803D] shrink-0" />
                  <span>Shared Firebase project ready for future Android integration</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
              {CORE_MODULES.map((label) => (
                <div
                  key={label}
                  className="py-3 border-b border-[#DCE6DF] text-sm font-medium text-[#12261C]"
                >
                  {label}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Cloud Database & Setup Transparency */}
        <section id="setup" className="bg-white border-t border-[#DCE6DF] py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <h2 className="font-display text-2xl font-bold text-[#12261C]">
              Cloud Database, Security &amp; Integration Status
            </h2>
            <p className="mt-2 text-sm text-[#4A6054] max-w-3xl">
              Express.js verifies every Firebase ID token and persists all 9 collections directly in
              Cloud Firestore under deployed role-based security rules.
            </p>

            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
              <div className="p-5 rounded-xl border border-[#DCE6DF] bg-[#F6FAF7]">
                <p className="font-semibold text-[#12261C]">Firebase Auth + Cloud Firestore</p>
                <p
                  className={`mt-1 text-xs font-medium ${
                    integrationStatus?.firestoreReachable ? 'text-[#4A6054]' : 'text-[#B45309]'
                  }`}
                >
                  {integrationStatus?.firestoreReachable
                    ? `Endpoint Reachable (${integrationStatus.firebaseProjectId}) · Sign in to verify live read/write`
                    : 'Not Yet Verified'}
                </p>
                <p className="mt-2 text-[#4A6054] leading-relaxed">
                  Email/Password and Google Sign-In are enabled and connected to your existing
                  Firebase project. Sign in to verify live Cloud Firestore read and write access.
                </p>
              </div>
              <div className="p-5 rounded-xl border border-[#DCE6DF] bg-[#F6FAF7]">
                <p className="font-semibold text-[#12261C]">Express.js API + Security Rules</p>
                <p className="mt-1 text-xs font-medium text-[#15803D]">Active and deployed</p>
                <p className="mt-2 text-[#4A6054] leading-relaxed">
                  Every API route verifies your Firebase Auth token and executes Firestore operations
                  enforced by deployed <code className="font-mono text-xs">firestore.rules</code>.
                </p>
              </div>
              <div className="p-5 rounded-xl border border-[#DCE6DF] bg-[#F6FAF7]">
                <p className="font-semibold text-[#12261C]">Android App &amp; Optional Alerts</p>
                <p className="mt-1 text-xs font-medium text-[#15803D]">
                  Free Tier · Paid Carriers Disabled
                </p>
                <p className="mt-2 text-[#4A6054] leading-relaxed">
                  Connect an Android app to the same Firebase project (
                  <code className="font-mono text-xs">
                    {integrationStatus?.firebaseProjectId || 'elderly-care-system'}
                  </code>
                  ) to share all records. Twilio SMS and SMTP email are optional and disabled by
                  default.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DCE6DF] bg-[#F6FAF7] py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#667C70]">
          <span>Senior Well Guard — Elderly Healthcare Coordination System</span>
          <span>React · Express.js · Firebase Authentication · Cloud Firestore</span>
        </div>
      </footer>

      {/* Auth / Role Onboarding Modal */}
      {(authOpen || showOnboardingModal) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12261C]/50 backdrop-blur-[2px] p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <div className="bg-white border border-[#DCE6DF] rounded-2xl w-full max-w-lg p-6 sm:p-7 shadow-xl my-auto">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 id="auth-modal-title" className="font-display text-xl font-bold text-[#12261C]">
                  {showOnboardingModal
                    ? 'Complete Your Care Role Profile'
                    : authTab === 'login'
                    ? 'Sign in to Senior Well Guard'
                    : 'Create your care account'}
                </h2>
                <p className="text-xs text-[#667C70] mt-0.5">
                  {showOnboardingModal
                    ? `Signed in${
                        pendingOnboardingUser?.suggestedEmail
                          ? ` as ${pendingOnboardingUser.suggestedEmail}`
                          : ''
                      }. Choose your role to save your Cloud Firestore profile.`
                    : authTab === 'login'
                    ? 'Sign in with Firebase Authentication to access your dashboard.'
                    : 'Create a Firebase account and Cloud Firestore profile.'}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setAuthOpen(false);
                  setOnboardingStep(false);
                  if (pendingOnboardingUser && onCancelPendingOnboarding) {
                    await onCancelPendingOnboarding();
                  }
                }}
                aria-label="Close authentication modal"
                className="p-2 rounded-lg text-[#4A6054] hover:bg-[#EFF5F1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C]"
              >
                {error}
              </div>
            )}

            {showOnboardingModal ? (
              <form onSubmit={handleOnboardingSubmit} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#12261C] mb-1.5">
                    Select Your Care Role
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['elderly', 'family', 'caregiver'] as UserRole[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRole(r)}
                        className={`py-2.5 px-3 text-sm font-semibold rounded-lg border transition-colors capitalize cursor-pointer ${
                          role === r
                            ? 'bg-[#E8F5EC] border-[#15803D] text-[#166534]'
                            : 'bg-white border-[#DCE6DF] text-[#4A6054] hover:border-[#C3D4C8]'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="onboard-fullname" className="block text-xs font-semibold text-[#12261C] mb-1">
                    Full Name
                  </label>
                  <input
                    id="onboard-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="onboard-phone" className="block text-xs font-semibold text-[#12261C] mb-1">
                      Phone Number
                    </label>
                    <input
                      id="onboard-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 (555) 010-2030"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                    />
                  </div>
                  {role === 'elderly' ? (
                    <div>
                      <label htmlFor="onboard-blood" className="block text-xs font-semibold text-[#12261C] mb-1">
                        Blood Group
                      </label>
                      <select
                        id="onboard-blood"
                        value={bloodGroup}
                        onChange={(e) => setBloodGroup(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                      >
                        <option value="">Select (optional)</option>
                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                          <option key={bg} value={bg}>
                            {bg}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="onboard-rel" className="block text-xs font-semibold text-[#12261C] mb-1">
                        Relationship / Title
                      </label>
                      <input
                        id="onboard-rel"
                        type="text"
                        value={relationship}
                        onChange={(e) => setRelationship(e.target.value)}
                        placeholder={role === 'family' ? 'Daughter / Son' : 'Home Health Nurse'}
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8]"
                      />
                    </div>
                  )}
                </div>

                {role !== 'elderly' && (
                  <div>
                    <label htmlFor="onboard-carecode" className="block text-xs font-semibold text-[#12261C] mb-1">
                      Senior Care Code <span className="font-normal text-[#667C70]">(optional — link now or later)</span>
                    </label>
                    <input
                      id="onboard-carecode"
                      type="text"
                      value={careCode}
                      onChange={(e) => setCareCode(e.target.value.toUpperCase())}
                      placeholder="SWG-1234"
                      className="w-full px-3.5 py-2.5 text-sm font-mono uppercase rounded-lg border border-[#C3D4C8]"
                    />
                  </div>
                )}

                {role === 'elderly' && (
                  <label className="flex items-start gap-2.5 text-xs text-[#4A6054] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={includeStarterPlan}
                      onChange={(e) => setIncludeStarterPlan(e.target.checked)}
                      className="mt-0.5 accent-[#15803D] w-4 h-4"
                    />
                    <span>
                      Pre-fill starter care schedule in Cloud Firestore (medicines, appointments,
                      vitals &amp; emergency contacts)
                    </span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? 'Saving Profile...' : 'Save Profile & Open Dashboard'}
                </button>
              </form>
            ) : (
              <>
                {/* Segmented Mode Control */}
                <div className="mt-5 grid grid-cols-2 gap-1 p-1 bg-[#EFF5F1] rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('login');
                      setError(null);
                    }}
                    className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                      authTab === 'login'
                        ? 'bg-white text-[#12261C] shadow-xs'
                        : 'text-[#4A6054] hover:text-[#12261C]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('register');
                      setError(null);
                    }}
                    className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                      authTab === 'register'
                        ? 'bg-white text-[#12261C] shadow-xs'
                        : 'text-[#4A6054] hover:text-[#12261C]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {/* Google Sign-In (Ready immediately via Firebase Provisioning) */}
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={handleGoogleAuth}
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-[#12261C] bg-white hover:bg-[#F6FAF7] border border-[#C3D4C8] rounded-lg transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.23 1.18-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.03 21.19 7.21 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.02 14.03c-.25-.74-.39-1.53-.39-2.34s.14-1.6.39-2.34V6.21H1.01C.37 7.49 0 8.93 0 10.45v2.48c0 1.52.37 2.96 1.01 4.24l4.01-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.81 1.01 6.86l4.01 3.14C6 6.94 8.75 4.75 12 4.75Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>
                </div>

                <div className="my-4 flex items-center gap-3 text-xs text-[#667C70]">
                  <span className="flex-1 h-px bg-[#DCE6DF]" />
                  <span>or use Email &amp; Password</span>
                  <span className="flex-1 h-px bg-[#DCE6DF]" />
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  {authTab === 'register' && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-[#12261C] mb-1.5">
                          Select Role
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {(['elderly', 'family', 'caregiver'] as UserRole[]).map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => setRole(r)}
                              className={`py-2.5 px-3 text-sm font-semibold rounded-lg border transition-colors capitalize cursor-pointer ${
                                role === r
                                  ? 'bg-[#E8F5EC] border-[#15803D] text-[#166534]'
                                  : 'bg-white border-[#DCE6DF] text-[#4A6054] hover:border-[#C3D4C8]'
                              }`}
                            >
                              {r}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label htmlFor="auth-fullname" className="block text-xs font-semibold text-[#12261C] mb-1">
                          Full Name
                        </label>
                        <input
                          id="auth-fullname"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder={role === 'elderly' ? 'e.g. Margaret Sharma' : 'e.g. Ananya Sharma'}
                          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8] bg-white text-[#12261C]"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-semibold text-[#12261C] mb-1">
                      Email Address
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8] bg-white text-[#12261C]"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-semibold text-[#12261C] mb-1">
                      Password{' '}
                      {authTab === 'register' && (
                        <span className="font-normal text-[#667C70]">(min 8 characters)</span>
                      )}
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={authTab === 'register' ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8] bg-white text-[#12261C]"
                    />
                  </div>

                  {authTab === 'register' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="auth-phone" className="block text-xs font-semibold text-[#12261C] mb-1">
                            Phone Number
                          </label>
                          <input
                            id="auth-phone"
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+1 (555) 010-2030"
                            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8] bg-white text-[#12261C]"
                          />
                        </div>
                        {role === 'elderly' ? (
                          <div>
                            <label htmlFor="auth-blood" className="block text-xs font-semibold text-[#12261C] mb-1">
                              Blood Group
                            </label>
                            <select
                              id="auth-blood"
                              value={bloodGroup}
                              onChange={(e) => setBloodGroup(e.target.value)}
                              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8] bg-white text-[#12261C]"
                            >
                              <option value="">Select (optional)</option>
                              {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                                <option key={bg} value={bg}>
                                  {bg}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div>
                            <label htmlFor="auth-rel" className="block text-xs font-semibold text-[#12261C] mb-1">
                              Relationship / Title
                            </label>
                            <input
                              id="auth-rel"
                              type="text"
                              value={relationship}
                              onChange={(e) => setRelationship(e.target.value)}
                              placeholder={role === 'family' ? 'Daughter / Son' : 'Home Health Nurse'}
                              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#C3D4C8] bg-white text-[#12261C]"
                            />
                          </div>
                        )}
                      </div>

                      {role !== 'elderly' && (
                        <div>
                          <label htmlFor="auth-carecode" className="block text-xs font-semibold text-[#12261C] mb-1">
                            Senior Care Code{' '}
                            <span className="font-normal text-[#667C70]">(optional — link now or later)</span>
                          </label>
                          <input
                            id="auth-carecode"
                            type="text"
                            value={careCode}
                            onChange={(e) => setCareCode(e.target.value.toUpperCase())}
                            placeholder="SWG-1234"
                            className="w-full px-3.5 py-2.5 text-sm font-mono uppercase rounded-lg border border-[#C3D4C8] bg-white text-[#12261C]"
                          />
                        </div>
                      )}

                      {role === 'elderly' && (
                        <label className="flex items-start gap-2.5 text-xs text-[#4A6054] cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={includeStarterPlan}
                            onChange={(e) => setIncludeStarterPlan(e.target.checked)}
                            className="mt-0.5 accent-[#15803D] w-4 h-4"
                          />
                          <span>
                            Pre-fill starter care schedule in Cloud Firestore (sample medicines,
                            appointments, vitals &amp; contacts)
                          </span>
                        </label>
                      )}
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {submitting
                      ? 'Please wait...'
                      : authTab === 'login'
                      ? 'Sign In'
                      : 'Create Account & Enter Dashboard'}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
