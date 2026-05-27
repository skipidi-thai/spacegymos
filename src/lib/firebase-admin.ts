
import admin from 'firebase-admin';

if (!admin.apps.length) {
  // Resolve the Firebase project ID from any of the common env vars.
  // In Codespaces / local dev we usually only have NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  // which means applicationDefault() cannot auto-detect a project. We pass it
  // explicitly so the Admin SDK can target the correct project.
  const isDev = process.env.NODE_ENV === 'development';
  
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (!projectId) {
    throw new Error('Firebase project ID not found in environment variables (FIREBASE_PROJECT_ID, GOOGLE_CLOUD_PROJECT, GCLOUD_PROJECT, or NEXT_PUBLIC_FIREBASE_PROJECT_ID)');
  }

  // Prefer an explicit service account JSON if provided
  // (FIREBASE_SERVICE_ACCOUNT can hold the JSON string).
  let credential: admin.credential.Credential;
  const saJson = process.env.FIREBASE_SERVICE_ACCOUNT;
  
  if (saJson) {
    try {
      credential = admin.credential.cert(JSON.parse(saJson));
      console.debug('Using Firebase service account from FIREBASE_SERVICE_ACCOUNT');
    } catch (e) {
      console.warn('Invalid FIREBASE_SERVICE_ACCOUNT JSON, falling back to applicationDefault().');
      credential = admin.credential.applicationDefault();
    }
  } else {
    credential = admin.credential.applicationDefault();
    if (isDev) {
      console.debug('Using Application Default Credentials (development mode)');
    }
  }

  admin.initializeApp({
    credential,
    projectId,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  });
  
  console.debug(`Firebase Admin initialized for project: ${projectId} (${isDev ? 'development' : 'production'})`);
}

const db = admin.firestore();

// Allow `undefined` field values in writes without throwing — they will be
// stripped instead of causing the entire document write to fail.
// This is critical for AI-generated data where many optional fields may be missing.
try {
  db.settings({ ignoreUndefinedProperties: true });
} catch (e) {
  // settings() can only be called once; ignore if already configured elsewhere.
  console.debug('[firebase-admin] ignoreUndefinedProperties already set or settings locked:', (e as Error)?.message);
}

const storage = admin.storage();

export { admin, db, storage };
