import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const firebaseApp = app;
export const firebaseAuth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
// Pass explicit firestoreDatabaseId from firebase-applet-config.json
export const firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const isFirebaseConfigured = true;
export const firebaseProjectId = firebaseConfig.projectId;
export const firestoreDatabaseId = firebaseConfig.firestoreDatabaseId;

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: Cloud Firestore client is offline.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
