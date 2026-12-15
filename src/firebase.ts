import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { connectAuthEmulator, getAuth, initializeAuth } from 'firebase/auth';
import type { Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, initializeFirestore } from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import { Platform } from 'react-native';

import { EMULATOR_HOST, firebaseConfig, IS_CONFIGURED, USE_EMULATOR } from './config';

let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

function init() {
  if (!IS_CONFIGURED) throw new Error('Firebase is not set up yet');
  const fresh = getApps().length === 0;
  const app = fresh ? initializeApp(firebaseConfig) : getApp();

  if (Platform.OS === 'web') {
    authInstance = getAuth(app);
  } else {
    // On a phone the sign-in must be saved to the device's storage, otherwise every restart of the
    // app would look like a brand-new phone and the employee would lose their link.
    // getReactNativePersistence exists only in the React Native build of firebase/auth.
    const rnPersistence = (FirebaseAuth as any).getReactNativePersistence;
    try {
      authInstance = initializeAuth(app, { persistence: rnPersistence(AsyncStorage) });
    } catch {
      authInstance = getAuth(app); // already initialised (hot reload)
    }
  }

  try {
    dbInstance = initializeFirestore(app, { ignoreUndefinedProperties: true });
  } catch {
    dbInstance = getFirestore(app);
  }

  if (USE_EMULATOR && fresh) {
    connectAuthEmulator(authInstance, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(dbInstance, EMULATOR_HOST, 8080);
  }
}

export function auth(): Auth {
  if (!authInstance) init();
  return authInstance as Auth;
}

export function db(): Firestore {
  if (!dbInstance) init();
  return dbInstance as Firestore;
}
