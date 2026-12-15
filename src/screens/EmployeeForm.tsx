import React, { useState } from 'react';

import { errorText } from '../data/api';
import { t, tk } from '../lib/i18n';
import { dateKey, dmyToKey, keyToDMY } from '../lib/time';
import type { DateKey } from '../lib/time';
import { DEFAULT_SETTINGS, isValidAccountNumber, isValidIfsc, SITES } from '../lib/types';
import type { SiteNames, SiteNo } from '../lib/types';
import { Btn, C, Chips, Choice, Field, Gap, H2, Notice, Row, Txt } from '../ui/kit';
import { UpiField, upiError } from '../ui/UpiField';

export type EmployeeFormValues = {
  name: string;
  phone: string;
  job: string;
  salary: number;
  joinDate: DateKey;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  upiId: string;
  upiName: string;
  site: SiteNo;
};

// Saved in the database in these words; shown in the phone's language.
const JOBS = [tk('Cook'), tk('Helper'), tk('Waiter'), tk('Cashier'), tk('Safai'), tk('Other')];

/** A job as saved ('Cook') in the phone's language. Jobs typed some other way are shown as they are. */
export function jobLabel(job: string): string {
  return JOBS.includes(job) ? t(job) : job;
}

/**
 * The staff details form. Used by a staff member applying from their own phone, and by the admin
 * when approving, editing or adding someone. UPI and bank details may be left empty (salary paid
 * in cash), but if any bank detail is filled, all three must be filled and valid.
 */
export function EmployeeForm({
  initial,
  submitLabel,
  onSubmit,
  byAdmin,
  siteNames = DEFAULT_SETTINGS.siteNames,
}: {
  initial?: Partial<Omit<EmployeeFormValues, 'site'>> & { site?: SiteNo | null };
  submitLabel: string;
  onSubmit: (v: EmployeeFormValues) => Promise<void>;
  byAdmin?: boolean;
  /** The canteens' names. A phone that is not signed in yet cannot read them, and uses the usual names. */
  siteNames?: SiteNames;
}) {
  const [site, setSite] = useState<SiteNo | null>(initial?.site ?? null);
  const [name, setName] = useState(initial?.name ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [job, setJob] = useState(initial?.job || 'Helper');
  const [salary, setSalary] = useState(initial?.salary ? String(initial.salary) : '');
  const [join, setJoin] = useState(keyToDMY(initial?.joinDate ?? dateKey(Date.now())));
  const [bankName, setBankName] = useState(initial?.bankName ?? '');
  const [account, setAccount] = useState(initial?.accountNumber ?? '');
  const [account2, setAccount2] = useState(initial?.accountNumber ?? '');
  const [ifsc, setIfsc] = useState(initial?.ifsc ?? '');
  const [upiId, setUpiId] = useState(initial?.upiId ?? '');
  const [upiName, setUpiName] = useState(initial?.upiName ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function submit() {
    const e: Record<string, string> = {};
    const cleanName = name.trim().replace(/\s+/g, ' ');
    const cleanPhone = phone.replace(/\D/g, '');
    const salaryNum = Number(salary.replace(/[, ]/g, ''));
    const joinKey = dmyToKey(join);
    const cleanBank = bankName.trim();
    const cleanAccount = account.replace(/\s/g, '');
    const cleanIfsc = ifsc.trim().toUpperCase();
    const cleanUpi = upiId.trim().toLowerCase();

    if (site == null) e.site = byAdmin ? t('Canteen chunein.') : t('Apni canteen chunein.');
    if (cleanName.length < 2) e.name = t('Poora naam likhein.');
    if (cleanPhone.length !== 10) e.phone = t('10 digit ka mobile number likhein.');
    if (!salary.trim() || !Number.isFinite(salaryNum) || salaryNum <= 0 || salaryNum > 1000000) {
      e.salary = t('Mahine ki salary rupaye mein likhein, jaise 12000.');
    }
    if (!joinKey) e.join = t('Date aise likhein: 07-12-2026');
    const upiProblem = upiError(cleanUpi);
    if (upiProblem) e.upi = upiProblem;

    const anyBank = !!cleanBank || !!cleanAccount || !!cleanIfsc;
    if (anyBank) {
      if (cleanBank.length < 2) e.bankName = t('Bank ka naam likhein.');
      if (!isValidAccountNumber(cleanAccount)) e.account = t('Account number 9 se 18 digit ka hota hai.');
      else if (cleanAccount !== account2.replace(/\s/g, '')) e.account2 = t('Dono baar account number same hona chahiye.');
      if (!isValidIfsc(cleanIfsc)) e.ifsc = t('IFSC 11 letter ka hota hai, jaise SBIN0001234.');
    }

    setErrors(e);
    setFailed(null);
    if (Object.keys(e).length > 0 || !joinKey || site == null) return;

    setBusy(true);
    try {
      await onSubmit({
        name: cleanName,
        phone: cleanPhone,
        job,
        salary: Math.round(salaryNum),
        joinDate: joinKey,
        bankName: cleanBank,
        accountNumber: cleanAccount,
        ifsc: cleanIfsc,
        upiId: cleanUpi,
        upiName: cleanUpi ? upiName : '',
        site,
      });
    } catch (err: any) {
      setFailed(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Txt semi style={{ marginBottom: 6 }}>
        {byAdmin ? t('Kis canteen mein kaam karte hain') : t('Aap kis canteen mein kaam karte hain?')}
      </Txt>
      {/* Two rows of two: four names side by side broke in the middle of a word on a phone. */}
      {[SITES.slice(0, 2), SITES.slice(2)].map((pair, i) => (
        <Row key={i} gap={8} style={{ marginBottom: i === 0 ? 8 : errors.site ? 4 : 14 }}>
          {pair.map((n) => (
            <Choice
              key={n}
              label={siteNames[n - 1]}
              tone="kesar"
              on={site === n}
              onPress={() => setSite(n)}
              testID={`f-site-${n}`}
            />
          ))}
        </Row>
      ))}
      {errors.site ? (
        <Txt small color={C.bad} style={{ marginBottom: 12 }}>
          {errors.site}
        </Txt>
      ) : null}
      <Field label={t('Poora naam')} value={name} onChangeText={setName} placeholder={t('Jaise: Rahul Kumar')} autoCapitalize="words" maxLength={60} error={errors.name} testID="f-name" />
      <Field label={t('Mobile number')} value={phone} onChangeText={setPhone} placeholder={t('10 digit')} keyboardType="number-pad" maxLength={10} error={errors.phone} testID="f-phone" />
      <Chips label={t('Kaam')} options={JOBS.map((j) => ({ value: j, label: t(j) }))} value={job} onChange={setJob} />
      <Field
        label={t('Mahine ki salary (₹)')}
        value={salary}
        onChangeText={setSalary}
        placeholder={t('Jaise: 12000')}
        keyboardType="number-pad"
        maxLength={7}
        error={errors.salary}
        hint={byAdmin ? undefined : t('Admin ise check karke pakka karega.')}
        testID="f-salary"
      />
      <Field
        label={t('Kaam shuru karne ki date')}
        value={join}
        onChangeText={setJoin}
        placeholder="DD-MM-YYYY"
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        error={errors.join}
        hint={t('Din-Mahina-Saal, jaise 07-12-2026')}
        testID="f-join"
      />

      <Gap h={6} />
      <H2>{t('Salary kahan bhejein')}</H2>
      <Txt small muted style={{ marginBottom: 12 }}>
        {byAdmin
          ? t('UPI ya bank account, jo ho wo bharein. Cash dete hain to dono khali chhod dein.')
          : t('Apna UPI ya bank account dein, taaki admin salary direct bhej sake. Ye sirf admin ko dikhega. Cash mein lete hain to khali chhod dein.')}
      </Txt>
      <UpiField
        upiId={upiId}
        onChange={(id, nm) => {
          setUpiId(id);
          setUpiName(nm);
        }}
        error={errors.upi}
        byAdmin={byAdmin}
      />
      <Field label={t('Bank ka naam')} value={bankName} onChangeText={setBankName} placeholder={t('Jaise: State Bank of India')} autoCapitalize="words" maxLength={60} error={errors.bankName} testID="f-bank" />
      <Field label={t('Account number')} value={account} onChangeText={setAccount} placeholder={t('9 se 18 digit')} keyboardType="number-pad" maxLength={18} error={errors.account} testID="f-account" />
      <Field label={t('Account number dobara likhein')} value={account2} onChangeText={setAccount2} placeholder={t('Wahi number phir se')} keyboardType="number-pad" maxLength={18} error={errors.account2} testID="f-account2" />
      <Field label={t('IFSC code')} value={ifsc} onChangeText={(text) => setIfsc(text.toUpperCase())} placeholder={t('Jaise: SBIN0001234')} autoCapitalize="characters" maxLength={11} error={errors.ifsc} hint={t('Passbook ya cheque par likha hota hai.')} testID="f-ifsc" />

      {Object.keys(errors).length > 0 ? <Notice tone="bad" text={t('Upar laal mark wali jagah theek karein.')} /> : null}
      {failed ? <Notice tone="bad" text={failed} /> : null}
      <Btn label={submitLabel} onPress={submit} busy={busy} testID="f-submit" />
    </>
  );
}
