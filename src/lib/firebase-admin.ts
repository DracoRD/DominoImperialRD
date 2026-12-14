import fs from 'node:fs';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

let projectId = process.env.FIREBASE_PROJECT_ID || 'rock-glow-k8f9p';
try {
  const cfgPath = new URL('../../firebase-applet-config.json', import.meta.url);
  if (fs.existsSync(cfgPath)) {
    const firebaseConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (firebaseConfig?.projectId) projectId = firebaseConfig.projectId;
  }
} catch {
  // Fallback to default/env projectId
}

if (!getApps().length) {
  initializeApp({ projectId });
}

export const adminAuth = getAuth();
