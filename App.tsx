import { Mukta_400Regular } from '@expo-google-fonts/mukta/400Regular';
import { Mukta_500Medium } from '@expo-google-fonts/mukta/500Medium';
import { Mukta_600SemiBold } from '@expo-google-fonts/mukta/600SemiBold';
import { Mukta_700Bold } from '@expo-google-fonts/mukta/700Bold';
import { YatraOne_400Regular } from '@expo-google-fonts/yatra-one/400Regular';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import type { User } from 'firebase/auth';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { IS_CONFIGURED } from './src/config';
import { isClaimingAdmin, logout, watchAdminRecord, watchAuth } from './src/data/api';
import { t } from './src/lib/i18n';
import { APP_NAME } from './src/lib/types';
import { initNotifications } from './src/push';
import { AdminRoot } from './src/screens/admin/AdminRoot';
import { EmployeeGate } from './src/screens/EmployeeGate';
import { AdminAuth, EmployeeAuth, Welcome } from './src/screens/Welcome';
import { Btn, C, Loading, Notice, Screen } from './src/ui/kit';
import { LangProvider } from './src/ui/lang';

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Mukta_400Regular,
    Mukta_500Medium,
    Mukta_600SemiBold,
    Mukta_700Bold,
    YatraOne_400Regular,
  });
  // Never keep anyone out of the app over a typeface: after a short wait, go on with the phone's own.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  if (!fontsLoaded && !fontError && !waited) {
    return <View style={{ flex: 1, backgroundColor: C.kadak }} />;
  }
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <LangProvider>
        <Root />
      </LangProvider>
    </SafeAreaProvider>
  );
}

type Mode = 'welcome' | 'employee' | 'admin';

// Which login the person used last, so that signing out puts them back on the same door. Until
// somebody has actually been signed in, the app opens on the welcome screen as before.
let wasAdminLogin = false;
let signedInOnce = false;

/**
 * Chooses what to show from who is signed in on this phone:
 *   nobody                       → welcome / staff login / admin login
 *   a phone from an older app    → EmployeeGate (quiet sign-in, no password)
 *   an email account             → the admin's screens if it is the admin's, else the staff screens
 */
function Root() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>('welcome');

  useEffect(() => {
    if (!IS_CONFIGURED) return;
    void initNotifications();
    return watchAuth((u) => {
      // After signing out, each person lands back on the door they came in by.
      if (u) signedInOnce = true;
      else if (signedInOnce) setMode(wasAdminLogin ? 'admin' : 'employee');
      setUser(u);
    });
  }, []);

  if (!IS_CONFIGURED) {
    return (
      <Screen title={APP_NAME} brand>
        <Notice
          tone="warn"
          text={t('App ka setup abhi poora nahi hua hai: database (Firebase) ki details daalni baaki hai. Jisne app banaya hai usse kahein.')}
        />
      </Screen>
    );
  }
  if (user === undefined) return <Loading text={t('Khul raha hai...')} />;

  if (!user) {
    if (mode === 'employee') return <EmployeeAuth onBack={() => setMode('welcome')} />;
    if (mode === 'admin') return <AdminAuth onBack={() => setMode('welcome')} />;
    return <Welcome onEmployee={() => setMode('employee')} onAdmin={() => setMode('admin')} />;
  }
  if (user.isAnonymous) return <EmployeeGate uid={user.uid} />;
  return <AccountGate uid={user.uid} email={user.email ?? ''} />;
}

/** An email account: the admin's own opens the admin screens, every other one is a staff member. */
function AccountGate({ uid, email }: { uid: string; email: string }) {
  const [rec, setRec] = useState<{ uid: string; email: string } | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const isAdmin = !!rec && rec.uid === uid;
  useEffect(() => {
    wasAdminLogin = isAdmin;
  }, [isAdmin]);

  useEffect(() => {
    setRec(undefined);
    return watchAdminRecord(
      (r) => {
        setRec(r);
        setFailed(false);
      },
      () => setFailed(true)
    );
  }, [uid]);

  if (failed) {
    return (
      <Screen title={APP_NAME} brand>
        <Notice tone="bad" text={t('Data nahi aa paaya. Internet check karke app dobara kholein.')} />
        <Btn label={t('Logout')} onPress={() => void logout()} kind="outline" />
      </Screen>
    );
  }
  if (rec === undefined) return <Loading text={t('Khul raha hai...')} />;
  if (isClaimingAdmin()) return <Loading text={t('Admin account ban raha hai...')} />;
  if (rec && rec.uid === uid) return <AdminRoot email={email} />;
  return <EmployeeGate uid={uid} email={email} />;
}
