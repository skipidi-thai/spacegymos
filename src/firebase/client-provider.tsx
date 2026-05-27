'use client';

import React, { useMemo, useState, type ReactNode } from 'react';
import { FirebaseProvider } from '@/firebase/provider';
import { initializeFirebase } from '@/firebase';

interface FirebaseClientProviderProps {
  children: ReactNode;
}

export function FirebaseClientProvider({ children }: FirebaseClientProviderProps) {
  const [initError, setInitError] = useState<string | null>(null);
  
  const firebaseServices = useMemo(() => {
    try {
      // Initialize Firebase on the client side, once per component mount.
      const isDev = process.env.NODE_ENV === 'development';
      console.debug(`[Firebase] Initializing in ${isDev ? 'development' : 'production'} mode`);
      
      const services = initializeFirebase();
      console.debug('[Firebase] Initialization successful');
      return services;
    } catch (error: any) {
      const message = error?.message || 'Unknown Firebase initialization error';
      console.error('[Firebase] Initialization failed:', message);
      setInitError(message);
      throw error;
    }
  }, []);

  if (initError) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        backgroundColor: '#f8f9fa',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        padding: '20px',
      }}>
        <div style={{
          maxWidth: '500px',
          padding: '24px',
          backgroundColor: 'white',
          borderRadius: '8px',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)',
          textAlign: 'center',
        }}>
          <h1 style={{ color: '#d32f2f', marginBottom: '12px' }}>Firebase Initialization Error</h1>
          <p style={{ color: '#666', marginBottom: '12px' }}>{initError}</p>
          <p style={{ color: '#999', fontSize: '12px', marginBottom: '12px' }}>
            Check that all NEXT_PUBLIC_FIREBASE_* environment variables are properly set in your .env file.
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '8px 16px',
              backgroundColor: '#1976d2',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <FirebaseProvider
      firebaseApp={firebaseServices.firebaseApp}
      auth={firebaseServices.auth}
      firestore={firebaseServices.firestore}
    >
      {children}
    </FirebaseProvider>
  );
}