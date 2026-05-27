# SpaceGym OS - Development vs Production Guide

## Overview
This document explains how development and production environments are configured to work identically in this Next.js + Firebase + Genkit project.

## Environment Setup

### Development Environment (`NODE_ENV=development`)
```bash
npm run dev           # Starts Next.js dev server on port 9002
npm run genkit:dev    # Starts Genkit CLI with tsx (single run)
npm run genkit:watch  # Starts Genkit CLI with tsx in watch mode
```

**Dev Configuration:**
- `NODE_ENV=development` set explicitly in package.json scripts
- Firebase uses `firebaseConfig` from environment variables
- Genkit uses `gemini-2.5-flash` model with `debug` logging
- Firebase Admin SDK uses Application Default Credentials (ADC)
- Console output includes debug logs for troubleshooting

### Production Environment (`NODE_ENV=production`)
```bash
npm run build         # Builds Next.js application
npm start             # Starts Next.js production server
firebase deploy       # Deploys functions to Firebase
```

**Production Configuration:**
- `NODE_ENV=production` set explicitly in package.json scripts
- Firebase uses App Hosting's auto-injected configuration (via `initializeApp()`)
- Genkit uses `gemini-2.5-flash` model with `info` logging
- Firebase Admin SDK uses Service Account from Cloud Secret Manager
- Secrets managed via: `firebase apphosting:secrets:set SECRET_NAME`

## Configuration Files

### Package.json Scripts
```json
{
  "dev": "NODE_ENV=development next dev --turbopack -p 9002",
  "genkit:dev": "NODE_ENV=development genkit start -- tsx src/ai/dev.ts",
  "genkit:watch": "NODE_ENV=development genkit start -- tsx --watch src/ai/dev.ts",
  "build": "NODE_ENV=production next build",
  "start": "NODE_ENV=production next start"
}
```

**Key Point:** All scripts explicitly set `NODE_ENV` to ensure consistent behavior.

### TypeScript Configuration

#### Root `tsconfig.json`
- Target: ES2017
- Module: esnext (for Next.js)
- Strict mode enabled

#### Functions `tsconfig.json` 
- Target: ES2020
- Module: commonjs (for Node.js functions)
- Extends root tsconfig for consistency
- Optimized for Firebase Cloud Functions runtime

### Firebase Configuration Files

#### `apphosting.yaml` (Production)
- Sets all public environment variables (`NEXT_PUBLIC_*`)
- Defines secrets to be loaded from Cloud Secret Manager
- Specifies resource limits: 1024 MiB memory, 1 CPU, 60s timeout
- Concurrency: 80 requests per instance

#### `firebase.json` (Functions)
- Specifies region: asia-southeast1
- Configures predeploy linting and build

#### `.firebaserc`
- Default project: `spacegym-os`
- Ensures consistent project targeting

## Environment Variables

### Public Variables (Committed to repo)
```
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID
NEXT_PUBLIC_META_PAGE_ID
NEXT_PUBLIC_META_ACCESS_TOKEN
```

**Development:** Loaded from `.env` file
**Production:** Set in `apphosting.yaml`

### Secret Variables (NOT committed)
```
GEMINI_API_KEY
FIREBASE_SERVICE_ACCOUNT (optional, for server-side)
INBODY_API_KEY (optional, for InBody integration)
INBODY_ACCOUNT_NAME (optional, for InBody integration)
```

**Development:** Loaded from `.env` file (git-ignored)
**Production:** Managed via Firebase Secret Manager

## Firebase Initialization

### Client-side (Browser)
File: `src/firebase/index.ts`

```typescript
// Try App Hosting auto-injection first (production)
firebaseApp = initializeApp();

// Fall back to firebaseConfig (development)
if (e) firebaseApp = initializeApp(firebaseConfig);
```

**Development Mode:**
- Always falls back to `firebaseConfig` from environment variables
- Logs debug messages about fallback

**Production Mode:**
- Firebase App Hosting automatically injects configuration
- Initialization succeeds without arguments
- Warning logged only if auto-injection fails

### Server-side (Node.js)
File: `src/lib/firebase-admin.ts`

```typescript
// 1. Resolve project ID from multiple env vars
projectId = FIREBASE_PROJECT_ID || GOOGLE_CLOUD_PROJECT || GCLOUD_PROJECT || NEXT_PUBLIC_FIREBASE_PROJECT_ID

// 2. Use service account if provided
credential = admin.credential.cert(JSON.parse(FIREBASE_SERVICE_ACCOUNT))

// 3. Fall back to Application Default Credentials
credential = admin.credential.applicationDefault()
```

**Development Mode:**
- Uses Application Default Credentials (ADC)
- Project ID resolved from `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- Logs debug messages

**Production Mode:**
- Uses Service Account from Cloud Secret Manager
- Credentials loaded via Cloud Secret Manager
- All logging goes to Cloud Logging

## Genkit AI Configuration

File: `src/ai/genkit.ts`

```typescript
const isDev = process.env.NODE_ENV === 'development';
const model = 'googleai/gemini-2.5-flash'; // Same model for both
const logLevel = isDev ? 'debug' : 'info';

export const ai = genkit({
  plugins: [googleAI()],
  model,
  logLevel
});
```

**Consistency:** Same model used in both environments ensures identical AI behavior.

## Deployment Checklist

### Before Production Deployment
1. ✅ Build and test locally:
   ```bash
   npm run build
   npm run start  # Test production build locally
   ```

2. ✅ Verify all secrets are set:
   ```bash
   firebase apphosting:secrets:list
   ```

3. ✅ Required secrets for production:
   ```bash
   firebase apphosting:secrets:set GEMINI_API_KEY
   ```

4. ✅ Functions build and lint pass:
   ```bash
   cd functions && npm run build && npm run lint
   ```

5. ✅ Type checking passes:
   ```bash
   npm run typecheck
   ```

### Deployment
```bash
# Deploy everything
firebase deploy

# Or deploy selectively
firebase deploy --only functions        # Cloud Functions only
firebase apphosting:deploy             # Next.js app only
```

## Troubleshooting

### Firebase Initialization Issues

**Dev Issue:** "Cannot auto-detect project ID"
- **Solution:** Ensure `.env` file has `NEXT_PUBLIC_FIREBASE_PROJECT_ID`

**Prod Issue:** "Credentials not found"
- **Solution:** Verify service account is set in Cloud Secret Manager

### Genkit Issues

**Dev Issue:** "API key not found"
- **Solution:** Check `.env` has `GEMINI_API_KEY`

**Prod Issue:** "Failed to initialize AI"
- **Solution:** Verify `GEMINI_API_KEY` is set via `firebase apphosting:secrets:set`

### Function Invocation Issues

**Issue:** "Functions region mismatch"
- **Solution:** Ensure `getFunctions()` is called with `'asia-southeast1'` to match `setGlobalOptions`

## Testing Environment Consistency

### Test Dev Build
```bash
npm run build
npm start  # This sets NODE_ENV=production
# Then test the production build locally
```

### Test Dev Functions
```bash
cd functions
npm run serve  # Starts emulator
```

### Verify Environment Variables
```bash
# Check what's loaded
node -e "console.log(process.env.NODE_ENV)"
node -e "console.log(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID)"
```

## References

- [Firebase App Hosting Documentation](https://firebase.google.com/docs/app-hosting)
- [Next.js Deployment Guide](https://nextjs.org/docs/deployment)
- [Genkit Documentation](https://firebase.google.com/docs/genkit)
- [Firebase Cloud Functions](https://firebase.google.com/docs/functions)
