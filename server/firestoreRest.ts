import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');

export function loadFirebaseConfig(): FirebaseAppletConfig {
  const raw = fs.readFileSync(configPath, 'utf8');
  return JSON.parse(raw) as FirebaseAppletConfig;
}

export const firebaseConfig = loadFirebaseConfig();

const adminApp =
  getApps().length > 0 ? getApp() : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);

export async function verifyFirebaseBearerToken(idToken: string): Promise<DecodedIdToken> {
  return adminAuth.verifyIdToken(idToken);
}

// -----------------------------------------------------------------------------
// Cloud Firestore v1 REST Client (Enforces firestore.rules via End-User Token)
// -----------------------------------------------------------------------------
const FIRESTORE_DB_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
  firebaseConfig.projectId
)}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents`;

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { mapValue: { fields: Record<string, FirestoreValue> } }
  | { arrayValue: { values: FirestoreValue[] } };

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(v: FirestoreValue): unknown {
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(fromFirestoreValue);
  if ('mapValue' in v) {
    const out: Record<string, unknown> = {};
    for (const [k, fv] of Object.entries(v.mapValue.fields ?? {})) {
      out[k] = fromFirestoreValue(fv);
    }
    return out;
  }
  return null;
}

function toFirestoreFields(data: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

function fromFirestoreDocument<T extends object>(
  doc: FirestoreDocument
): T & { id: string } {
  const id = doc.name.split('/').pop() || '';
  const data: Record<string, unknown> = {};
  for (const [k, fv] of Object.entries(doc.fields ?? {})) {
    data[k] = fromFirestoreValue(fv);
  }
  return { id, ...(data as T) };
}

export class FirestoreRestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function firestoreFetch<T>(
  url: string,
  idToken: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; status?: string };
    };
    const msg = errBody.error?.message || `Firestore error (${res.status})`;
    throw new FirestoreRestError(res.status, msg);
  }

  return (await res.json()) as T;
}

export async function getFirestoreDoc<T extends object>(
  collectionName: string,
  docId: string,
  idToken: string
): Promise<(T & { id: string }) | null> {
  const url = `${FIRESTORE_BASE}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  try {
    const doc = await firestoreFetch<FirestoreDocument>(url, idToken, { method: 'GET' });
    return fromFirestoreDocument<T>(doc);
  } catch (err) {
    if (err instanceof FirestoreRestError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function createFirestoreDoc<T extends object>(
  collectionName: string,
  data: T,
  idToken: string,
  explicitDocId?: string
): Promise<T & { id: string }> {
  // Always supply an explicit valid ID so Cloud Firestore REST evaluates
  // security rules against a concrete document ID rather than an empty auto-ID.
  const docId = explicitDocId || crypto.randomUUID();
  const url = `${FIRESTORE_BASE}/${encodeURIComponent(
    collectionName
  )}?documentId=${encodeURIComponent(docId)}`;
  const doc = await firestoreFetch<FirestoreDocument>(url, idToken, {
    method: 'POST',
    body: JSON.stringify({
      fields: toFirestoreFields(data as Record<string, unknown>),
    }),
  });
  return fromFirestoreDocument<T>(doc);
}

export async function updateFirestoreDoc<T extends object>(
  collectionName: string,
  docId: string,
  partialData: Record<string, unknown>,
  idToken: string
): Promise<T & { id: string }> {
  const fieldPaths = Object.keys(partialData).filter((k) => partialData[k] !== undefined);
  const maskParams = fieldPaths
    .map((fp) => `updateMask.fieldPaths=${encodeURIComponent(fp)}`)
    .join('&');
  const url = `${FIRESTORE_BASE}/${encodeURIComponent(collectionName)}/${encodeURIComponent(
    docId
  )}?${maskParams}&currentDocument.exists=true`;

  const doc = await firestoreFetch<FirestoreDocument>(url, idToken, {
    method: 'PATCH',
    body: JSON.stringify({
      fields: toFirestoreFields(partialData),
    }),
  });
  return fromFirestoreDocument<T>(doc);
}

export async function deleteFirestoreDoc(
  collectionName: string,
  docId: string,
  idToken: string
): Promise<void> {
  const url = `${FIRESTORE_BASE}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  await firestoreFetch<Record<string, never>>(url, idToken, { method: 'DELETE' });
}

export async function queryFirestoreCollection<T extends object>(
  collectionName: string,
  whereField: string,
  whereValue: string,
  idToken: string,
  limitCount = 200
): Promise<Array<T & { id: string }>> {
  const url = `${FIRESTORE_BASE}:runQuery`;
  const results = await firestoreFetch<Array<{ document?: FirestoreDocument }>>(url, idToken, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collectionName }],
        where: {
          fieldFilter: {
            field: { fieldPath: whereField },
            op: 'EQUAL',
            value: toFirestoreValue(whereValue),
          },
        },
        limit: limitCount,
      },
    }),
  });

  return results
    .filter((entry) => Boolean(entry.document))
    .map((entry) => fromFirestoreDocument<T>(entry.document!));
}

export async function probeFirestoreConnection(): Promise<{
  connected: boolean;
  rulesEnforced: boolean;
  detail: string;
}> {
  const probeUrl = `${FIRESTORE_BASE}/care_codes/healthcheck_probe`;
  try {
    const res = await fetch(probeUrl, { method: 'GET' });
    if (res.status === 403) {
      return {
        connected: true,
        rulesEnforced: true,
        detail: 'Cloud Firestore reachable and enforcing deployed security rules.',
      };
    }
    if (res.ok) {
      return {
        connected: true,
        rulesEnforced: false,
        detail: 'Cloud Firestore reachable.',
      };
    }
    const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    return {
      connected: false,
      rulesEnforced: false,
      detail: errBody.error?.message || `Firestore probe returned HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      connected: false,
      rulesEnforced: false,
      detail: err instanceof Error ? err.message : 'Unable to reach Cloud Firestore',
    };
  }
}
