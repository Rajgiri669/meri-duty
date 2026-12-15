import fileConfig from '../firebase.config.json';

/**
 * Development only: talk to the Firebase emulators on this computer instead of a real project.
 * Turned on by starting the app with EXPO_PUBLIC_USE_EMULATOR=1.
 */
export const USE_EMULATOR = process.env.EXPO_PUBLIC_USE_EMULATOR === '1';
export const EMULATOR_HOST = process.env.EXPO_PUBLIC_EMULATOR_HOST || '127.0.0.1';

export const firebaseConfig = USE_EMULATOR
  ? {
      apiKey: 'demo-key',
      authDomain: 'demo-cafeteria.firebaseapp.com',
      projectId: 'demo-cafeteria',
      storageBucket: '',
      messagingSenderId: '',
      appId: 'demo-app',
    }
  : fileConfig;

/** False until the real Firebase project's details are pasted into firebase.config.json. */
export const IS_CONFIGURED = USE_EMULATOR || (!!firebaseConfig.apiKey && !!firebaseConfig.projectId);
