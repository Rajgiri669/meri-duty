import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { logout, reapply, watchMyEmployee } from '../data/api';
import { t } from '../lib/i18n';
import { fmtMoney, keyToDMY } from '../lib/time';
import { APP_NAME, maskAccount } from '../lib/types';
import type { Employee } from '../lib/types';
import { stopTracking } from '../tracking/task';
import { DialScene } from '../ui/Dial';
import { Btn, Card, confirm, Gap, H2, Line, Loading, Notice, Screen } from '../ui/kit';
import { EmployeeForm, jobLabel } from './EmployeeForm';
import { EmployeeHome } from './EmployeeHome';
import { deviceName, Register } from './Welcome';

/**
 * Going back out. With an email account nothing is lost: the same email and password open the app
 * again. On an older phone that signed in quietly, the request sent from it is left behind.
 */
async function leave(hasAccount: boolean) {
  const yes = hasAccount
    ? await confirm(
        t('Logout karein?'),
        t('Aapka email aur password wahi rahega. Dobara usi se login kar sakte hain.'),
        t('Haan, logout')
      )
    : await confirm(
        t('Wapas jayein?'),
        t('Is phone se bheji gayi request chhoot jayegi. Ye tabhi karein jab galti se "staff" chun liya ho.'),
        t('Haan, wapas')
      );
  if (yes) await logout();
}

/** Decides what a signed-in staff phone sees: the form, "waiting for admin", or the attendance screen. */
export function EmployeeGate({ uid, email }: { uid: string; email?: string }) {
  const [emp, setEmp] = useState<Employee | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setEmp(undefined);
    return watchMyEmployee(
      uid,
      (e) => {
        setEmp(e);
        setFailed(false);
      },
      () => setFailed(true)
    );
  }, [uid]);

  const approved = emp?.status === 'approved';
  // An email account can simply log out and log back in; an older phone cannot.
  const hasAccount = !!email;
  const outLabel = hasAccount ? t('Logout') : t('Admin login par jayein');
  const goOut = () => void leave(hasAccount);
  useEffect(() => {
    // Someone who is no longer an approved employee must not keep being tracked.
    if (emp !== undefined && !approved) void stopTracking();
  }, [emp, approved]);

  if (failed) {
    return (
      <Screen title={APP_NAME} brand>
        <Notice tone="bad" text={t('Data nahi aa paaya. Internet check karke app dobara kholein.')} />
      </Screen>
    );
  }
  if (emp === undefined) return <Loading text={t('Khul raha hai...')} />;
  if (emp === null) return <Register onBack={goOut} />;
  if (approved) return <EmployeeHome emp={emp} />;

  if (emp.status === 'disabled') {
    return (
      <Screen title={t('Account band hai')}>
        <Notice
          tone="bad"
          text={t('Admin ne is phone ka attendance account band kar diya hai. Chalu karwane ke liye admin se baat karein.')}
        />
      </Screen>
    );
  }

  if (editing || emp.status === 'rejected') {
    return (
      <Screen title={t('Details theek karein')} onBack={editing ? () => setEditing(false) : undefined}>
        {emp.status === 'rejected' ? (
          <Notice
            tone="bad"
            text={t('Admin ne request reject kar di. Details theek karke dobara bhejein, ya admin se baat karein.')}
          />
        ) : null}
        <EmployeeForm
          initial={emp}
          submitLabel={t('Dobara bhejein')}
          onSubmit={async (v) => {
            await reapply(emp, { ...v, deviceName: deviceName() });
            setEditing(false);
          }}
        />
        {editing ? null : (
          <>
            <Gap />
            <Btn label={outLabel} onPress={goOut} kind="ghost" />
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen
      title={t('Admin ke approve karne ka intezaar')}
      subtitle={t('Request admin ke paas pahunch gayi hai')}
      hero={
        // A dark dial: nothing has been punched yet.
        <View style={{ alignItems: 'center', marginTop: 4 }}>
          <DialScene state="empty" size={170} />
        </View>
      }
    >
      <Notice
        text={t('Jaise hi admin approve karega, ye screen apne aap badal jayegi aur aap attendance laga payenge.')}
      />
      <Card>
        <H2>{t('Aapne ye bheja hai')}</H2>
        <Line label={t('Naam')} value={emp.name} />
        <Line label={t('Mobile')} value={emp.phone} />
        <Line label={t('Kaam')} value={jobLabel(emp.job)} />
        <Line label={t('Salary')} value={t('{amount} / mahina', { amount: fmtMoney(emp.salary) })} />
        <Line label={t('Kaam shuru')} value={keyToDMY(emp.joinDate)} />
        <Line label={t('UPI ID')} value={emp.upiId || t('Nahi diya')} />
        <Line
          label={t('Bank')}
          value={emp.accountNumber ? `${emp.bankName}, A/C ${maskAccount(emp.accountNumber)}` : t('Nahi diya')}
        />
      </Card>
      <Btn label={t('Kuch galat bhara? Theek karein')} onPress={() => setEditing(true)} kind="outline" testID="edit-application" />
      <Gap />
      <Btn label={outLabel} onPress={goOut} kind="ghost" />
    </Screen>
  );
}
