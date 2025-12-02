// Safe Firebase configuration helper
// 1) Paste your Firebase config values below or set them via environment variables in Vercel
// 2) If left blank or placeholder, the app will run in DEMO MODE (localStorage only)

import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Replace values with your Firebase project's keys, or leave as placeholders for demo mode.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "PASTE_YOUR_API_KEY_HERE",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
};

let app = null;
let auth = null;
let db = null;
let isDemoMode = false;

try {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey === 'PASTE_YOUR_API_KEY_HERE') {
    throw new Error('No API Key');
  }
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
} catch (e) {
  console.log('Firebase not configured, running in DEMO MODE (localStorage).');
  isDemoMode = true;
}

export { app, auth, db, isDemoMode };
