import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { t } from '../lib/i18n';
import { isValidUpiId, parseUpi } from '../lib/upi';
import type { UpiInfo } from '../lib/upi';
import { Btn, C, Field, Gap, Notice, Row, Sheet, Txt } from './kit';
import type { Tone } from './kit';

/** Camera sheet that looks for a UPI payment QR and hands back what it says. */
function ScanSheet({ onFound, onClose }: { onFound: (info: UpiInfo) => void; onClose: () => void }) {
  const [perm, ask] = useCameraPermissions();
  const [wrong, setWrong] = useState(false);
  const done = useRef(false);
  const asked = useRef(false);

  useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain && !asked.current) {
      asked.current = true;
      void ask();
    }
  }, [perm, ask]);

  return (
    <Sheet visible title={t('QR scan karein')} onClose={onClose}>
      {!perm ? (
        <Txt muted>{t('Khul raha hai...')}</Txt>
      ) : !perm.granted ? (
        <>
          <Notice
            tone="warn"
            text={t("Camera ki permission nahi mili. Phone ki Settings mein is app ke liye Camera 'Allow' karein, ya UPI ID haath se likh dein.")}
          />
          {perm.canAskAgain ? (
            <Btn label={t('Camera ki permission dein')} onPress={() => void ask()} />
          ) : (
            <Btn label={t('Settings kholein')} onPress={() => void Linking.openSettings()} kind="outline" />
          )}
        </>
      ) : (
        <>
          <Txt muted style={{ marginBottom: 12 }}>
            {t('Apne PhonePe, Google Pay ya Paytm ka "mera QR" camera ke saamne rakhein.')}
          </Txt>
          <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: C.ink, aspectRatio: 1 }}>
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                if (done.current) return;
                const info = parseUpi(data);
                if (info) {
                  done.current = true;
                  onFound(info);
                } else {
                  setWrong(true);
                }
              }}
            />
          </View>
          <Gap />
          {wrong ? <Notice tone="warn" text={t('Ye UPI payment ka QR nahi hai. Apne UPI app ka "mera QR" dikhayein.')} /> : null}
        </>
      )}
      <Gap />
      <Btn label={t('Wapas')} onPress={onClose} kind="ghost" />
    </Sheet>
  );
}

/**
 * Where an employee's UPI address is entered: typed, scanned from their payment QR with the
 * camera, or read from a screenshot of that QR.
 */
export function UpiField({
  upiId,
  onChange,
  error,
  byAdmin,
}: {
  upiId: string;
  /** `name` is the name written inside the QR, or '' when the address was typed. */
  onChange: (upiId: string, name: string) => void;
  error?: string | null;
  byAdmin?: boolean;
}) {
  const [scanning, setScanning] = useState(false);
  const [picking, setPicking] = useState(false);
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);

  function found(info: UpiInfo) {
    onChange(info.upiId, info.name);
    setMsg({
      tone: 'good',
      text: info.name
        ? t('QR se mil gaya: {id} ({name})', { id: info.upiId, name: info.name })
        : t('QR se mil gaya: {id}', { id: info.upiId }),
    });
  }

  async function pickPhoto() {
    setMsg(null);
    setPicking(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (res.canceled || !res.assets?.[0]) return;
      const codes = await scanFromURLAsync(res.assets[0].uri, ['qr']);
      const info = codes.map((c) => parseUpi(c.data)).find((x): x is UpiInfo => !!x);
      if (info) found(info);
      else {
        setMsg({
          tone: 'warn',
          text: t('Is photo mein UPI ka QR nahi mila. Saaf screenshot chunein, ya UPI ID haath se likh dein.'),
        });
      }
    } catch {
      setMsg({ tone: 'warn', text: t('Photo nahi padh paaye. UPI ID haath se likh dein.') });
    } finally {
      setPicking(false);
    }
  }

  return (
    <View>
      <Field
        label={t('UPI ID')}
        value={upiId}
        onChangeText={(text) => {
          setMsg(null);
          onChange(text.trim(), '');
        }}
        placeholder={t('Jaise: rahul@okhdfcbank')}
        keyboardType="email-address"
        maxLength={80}
        error={error}
        hint={
          byAdmin
            ? t('Staff ke PhonePe / Google Pay / Paytm ka UPI ID. Khali chhod sakte hain.')
            : t('PhonePe / Google Pay / Paytm mein "mera QR" ke neeche likha hota hai. Khali chhod sakte hain.')
        }
        testID="f-upi"
      />
      <Row gap={8} style={{ marginBottom: 14 }}>
        {Platform.OS !== 'web' ? (
          <Btn
            label={t('QR scan karein')}
            icon="camera"
            kind="soft"
            small
            style={{ flex: 1 }}
            onPress={() => {
              setMsg(null);
              setScanning(true);
            }}
            testID="upi-scan"
          />
        ) : null}
        <Btn
          label={t('QR ki photo chunein')}
          icon="image"
          kind="soft"
          small
          style={{ flex: 1 }}
          busy={picking}
          onPress={() => void pickPhoto()}
          testID="upi-pick"
        />
      </Row>
      {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
      {scanning ? (
        <ScanSheet
          onClose={() => setScanning(false)}
          onFound={(info) => {
            setScanning(false);
            found(info);
          }}
        />
      ) : null}
    </View>
  );
}

/** '' is fine (not given); anything else must look like a UPI address. */
export function upiError(upiId: string): string | null {
  if (!upiId) return null;
  return isValidUpiId(upiId) ? null : t('UPI ID aisa hota hai: naam@bank (jaise rahul@okhdfcbank).');
}
