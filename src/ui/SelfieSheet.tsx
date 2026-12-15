// The selfie taken with every Punch In and Punch Out, so the admin can see that the person who
// punched is the person whose phone it is.
//
// The photo is made small on the phone (about 360 pixels wide) before it goes anywhere: it is kept as
// text inside the database, which is free, instead of in file storage, which needs a paid plan.

import { CameraView, useCameraPermissions } from 'expo-camera';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import React, { useRef, useState } from 'react';
import { Linking, View } from 'react-native';

import { t } from '../lib/i18n';
import { Btn, C, Gap, Notice, Sheet } from './kit';

/** Wide enough to recognise a face, small enough to stay around 20 KB. */
const SELFIE_WIDTH = 360;

export function SelfieSheet({
  title,
  onDone,
  onClose,
}: {
  title: string;
  /** The photo as JPEG text (base64, no "data:" prefix). */
  onDone: (img: string) => void;
  onClose: () => void;
}) {
  const [perm, ask] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function shoot() {
    if (!cam.current || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const shot = await cam.current.takePictureAsync({ quality: 0.6, skipProcessing: false });
      if (!shot?.uri) throw new Error('NO_PHOTO');
      const small = await manipulateAsync(shot.uri, [{ resize: { width: SELFIE_WIDTH } }], {
        compress: 0.5,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (!small.base64) throw new Error('NO_PHOTO');
      onDone(small.base64);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Sheet visible title={title} onClose={onClose}>
      {!perm ? null : !perm.granted ? (
        <>
          <Notice tone="warn" text={t('Selfie ke liye camera allow karein.')} />
          <Btn
            label={t('Camera allow karein')}
            icon="camera"
            onPress={() => void (perm.canAskAgain ? ask() : Linking.openSettings())}
            testID="selfie-allow"
          />
        </>
      ) : (
        <>
          <View style={{ borderRadius: 22, overflow: 'hidden', backgroundColor: C.ink, aspectRatio: 3 / 4 }}>
            <CameraView ref={cam} style={{ flex: 1 }} facing="front" mirror />
          </View>
          <Gap />
          {failed ? <Notice tone="bad" text={t('Photo nahi aa paayi. Dobara try karein.')} /> : null}
          <Btn label={t('Selfie lein')} icon="camera" big onPress={() => void shoot()} busy={busy} testID="selfie-shoot" />
        </>
      )}
      <Gap />
      <Btn label={t('Wapas')} onPress={onClose} kind="ghost" />
    </Sheet>
  );
}
