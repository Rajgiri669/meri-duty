import * as Device from 'expo-device';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  adminCreate,
  adminLogin,
  applyAsEmployee,
  employeeLogin,
  employeeSignUp,
  errorText,
  sendAdminPasswordReset,
  sendPasswordReset,
} from '../data/api';
import { t } from '../lib/i18n';
import { APP_NAME } from '../lib/types';
import { DialScene } from '../ui/Dial';
import { Brand, Btn, C, Card, F, Field, G, Gap, Grain, Notice, Screen, SH, Txt } from '../ui/kit';
import { LangSwitch } from '../ui/lang';
import { Rise, useTilt } from '../ui/motion';
import { EmployeeForm } from './EmployeeForm';

export function deviceName(): string {
  const parts = [Device.manufacturer, Device.modelName].filter(Boolean);
  return parts.length ? parts.join(' ').slice(0, 80) : 'Browser';
}

/** First screen on a phone that is not signed in: choose staff or admin. */
export function Welcome({ onEmployee, onAdmin }: { onEmployee: () => void; onAdmin: () => void }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const tilt = useTilt();
  return (
    <View style={{ flex: 1, backgroundColor: C.kadak, backgroundImage: G.stage }}>
      <Grain on="dark" />
      <View
        style={{
          position: 'absolute',
          left: -120,
          top: -140,
          width: 380,
          height: 380,
          borderRadius: 190,
          backgroundImage: 'radial-gradient(circle, rgba(224,188,128,0.18) 0%, rgba(224,188,128,0.05) 45%, rgba(224,188,128,0) 68%)',
          pointerEvents: 'none',
        }}
      />
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} bounces={false} keyboardShouldPersistTaps="handled">
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 20, alignItems: 'flex-end' }}>
          <LangSwitch dark style={{ width: 200, marginBottom: 0 }} />
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 14 }}>
          <Rise delay={80} from={34} ms={620}>
            <DialScene state="full" size={Math.max(150, Math.min(250, Math.round(height * 0.3)))} sweep tilt={tilt} />
          </Rise>
          <Rise delay={360}>
            <Brand name={APP_NAME} size={50} style={{ marginTop: 2 }} />
          </Rise>
          <Rise delay={480}>
            <Text style={{ fontFamily: F.reg, fontSize: 16, lineHeight: 24, color: C.creamMuted, textAlign: 'center' }}>
              {t('Staff ki attendance aur salary ka hisaab')}
            </Text>
          </Rise>
        </View>
        <Rise
          delay={620}
          from={46}
          ms={560}
          style={{
            backgroundColor: C.milk,
            backgroundImage: G.page,
            borderTopLeftRadius: 34,
            borderTopRightRadius: 34,
            paddingHorizontal: 20,
            paddingTop: 26,
            paddingBottom: insets.bottom + 22,
            boxShadow: SH.float,
          }}
        >
          <Btn label={t('Main staff hoon')} onPress={onEmployee} big testID="go-employee" />
          <Gap />
          <Btn label={t('Admin login')} onPress={onAdmin} kind="outline" testID="go-admin" />
          <Txt small muted center style={{ marginTop: 14 }}>
            {t('Staff cafe ke andar aakar attendance lagate hain. Aane aur jaane ka time apne aap likha jata hai.')}
          </Txt>
        </Rise>
      </ScrollView>
    </View>
  );
}

/** A staff member's first-time form. Sending it signs this phone in and waits for the admin. */
export function Register({ onBack }: { onBack?: () => void }) {
  return (
    <Screen
      title={t('Apni details bharein')}
      subtitle={t('Ek baar bharna hai. Admin ke approve karne ke baad attendance chalu hogi.')}
      onBack={onBack}
    >
      <EmployeeForm
        submitLabel={t('Admin ko bhejein')}
        onSubmit={(v) => applyAsEmployee({ ...v, deviceName: deviceName() })}
      />
    </Screen>
  );
}

/**
 * A staff member's own login: email and password, so that logging out costs nothing. The same
 * account opens their record on any phone, and "Password bhool gaye?" emails them a new one.
 */
export function EmployeeAuth({ onBack }: { onBack: () => void }) {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetSent, setResetSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function forgot() {
    setError(null);
    setResetSent(null);
    if (!email.trim()) {
      setError(t('Pehle upar apna email likhein, phir "Password bhool gaye?" dabayein.'));
      return;
    }
    setResetBusy(true);
    try {
      await sendPasswordReset(email);
      if (mounted.current) setResetSent(email.trim());
    } catch (e) {
      if (mounted.current) setError(errorText(e));
    } finally {
      if (mounted.current) setResetBusy(false);
    }
  }

  async function go() {
    setError(null);
    setResetSent(null);
    if (!email.trim() || !password) {
      setError(t('Email aur password dono likhein.'));
      return;
    }
    if (creating && password.length < 6) {
      setError(t('Password kam se kam 6 letter ka rakhein.'));
      return;
    }
    if (creating && password !== password2) {
      setError(t('Dono baar password same hona chahiye.'));
      return;
    }
    setBusy(true);
    try {
      if (creating) await employeeSignUp(email, password);
      else await employeeLogin(email, password);
      // On success the app opens the staff screens by itself.
    } catch (e) {
      if (mounted.current) {
        setError(errorText(e));
        setBusy(false);
      }
    }
  }

  return (
    <Screen title={creating ? t('Apna account banayein') : t('Staff login')} onBack={onBack}>
      <Notice
        text={
          creating
            ? t('Apna Gmail (ya koi bhi email) aur ek password rakhein. Yahi aage har baar kaam aayega, isliye yaad rakhein.')
            : t('Jo email aur password aapne banaya tha, wahi likhein. Logout karne par bhi details dobara nahi bharni padengi.')
        }
      />
      <Card>
        <Field
          label={t('Email')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          placeholder="aapka@gmail.com"
          testID="e-email"
        />
        <Field label={t('Password')} value={password} onChangeText={setPassword} secure testID="e-pass" />
        {creating ? (
          <Field label={t('Password dobara likhein')} value={password2} onChangeText={setPassword2} secure testID="e-pass2" />
        ) : null}
        {error ? <Notice tone="bad" text={error} /> : null}
        {resetSent ? (
          <Notice
            tone="good"
            text={t('{email} par password badalne ka link bhej diya hai. Email kholkar naya password rakhein, phir yahan usi se login karein. Email na dikhe to Spam folder bhi dekhein.', { email: resetSent })}
          />
        ) : null}
        <Btn label={creating ? t('Account banayein') : t('Login')} onPress={go} busy={busy} testID="e-submit" />
        {!creating ? (
          <Btn label={t('Password bhool gaye?')} onPress={() => void forgot()} busy={resetBusy} kind="ghost" testID="e-forgot" />
        ) : null}
      </Card>
      <Btn
        label={creating ? t('Account pehle se hai? Login karein') : t('Pehli baar? Apna account banayein')}
        onPress={() => {
          setCreating(!creating);
          setError(null);
        }}
        kind="outline"
        testID="e-toggle"
      />
    </Screen>
  );
}

// Creating an admin account signs the phone in before the database has accepted the claim, which
// takes this screen off display for a moment. If the claim is then refused, the reason is carried
// here so the screen can show it when it comes back.
let carriedError: string | null = null;

/** Admin sign-in, and (first time only) creating the admin account. */
export function AdminAuth({ onBack }: { onBack: () => void }) {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetSent, setResetSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(() => {
    const e = carriedError;
    carriedError = null;
    return e;
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function forgot() {
    setError(null);
    setResetSent(null);
    if (!email.trim()) {
      setError(t('Pehle upar apna admin email likhein, phir "Password bhool gaye?" dabayein.'));
      return;
    }
    setResetBusy(true);
    try {
      await sendAdminPasswordReset(email);
      if (mounted.current) setResetSent(email.trim());
    } catch (e) {
      if (mounted.current) setError(errorText(e));
    } finally {
      if (mounted.current) setResetBusy(false);
    }
  }

  async function go() {
    setError(null);
    setResetSent(null);
    if (!email.trim() || !password) {
      setError(t('Email aur password dono likhein.'));
      return;
    }
    if (creating && password.length < 6) {
      setError(t('Password kam se kam 6 letter ka rakhein.'));
      return;
    }
    if (creating && password !== password2) {
      setError(t('Dono baar password same hona chahiye.'));
      return;
    }
    setBusy(true);
    try {
      if (creating) await adminCreate(email, password);
      else await adminLogin(email, password);
      // On success the app switches to the admin screens by itself.
    } catch (e) {
      if (mounted.current) {
        setError(errorText(e));
        setBusy(false);
      } else {
        carriedError = errorText(e);
      }
    }
  }

  return (
    <Screen title={creating ? t('Admin account banayein') : t('Admin login')} onBack={onBack}>
      {creating ? (
        <Notice
          text={t('Ye sirf ek baar hota hai. Jo pehle account banayega wahi admin rahega, isliye ise staff ko app dene se pehle bana lein. Password yaad rakhein.')}
        />
      ) : null}
      <Card>
        <Field label={t('Email')} value={email} onChangeText={setEmail} keyboardType="email-address" placeholder="aapka@email.com" testID="a-email" />
        <Field label={t('Password')} value={password} onChangeText={setPassword} secure testID="a-pass" />
        {creating ? (
          <Field label={t('Password dobara likhein')} value={password2} onChangeText={setPassword2} secure testID="a-pass2" />
        ) : null}
        {error ? <Notice tone="bad" text={error} /> : null}
        {resetSent ? (
          <Notice
            tone="good"
            text={t('Agar {email} admin ka email hai, to us par password badalne ka link bhej diya hai. Email kholkar naya password rakhein, phir yahan usi se login karein. Email na dikhe to Spam folder bhi dekhein.', { email: resetSent })}
          />
        ) : null}
        <Btn label={creating ? t('Admin account banayein') : t('Login')} onPress={go} busy={busy} testID="a-submit" />
        {!creating ? (
          <Btn label={t('Password bhool gaye?')} onPress={() => void forgot()} busy={resetBusy} kind="ghost" testID="a-forgot" />
        ) : null}
      </Card>
      <Btn
        label={creating ? t('Account pehle se hai? Login karein') : t('Pehli baar? Admin account banayein')}
        onPress={() => {
          setCreating(!creating);
          setError(null);
        }}
        kind="outline"
        testID="a-toggle"
      />
    </Screen>
  );
}
