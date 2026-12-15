import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { qrPath } from '../lib/qr';

/** A QR code on a white card, with the quiet border scanners need. */
export function QrCode({ value, size = 220, label }: { value: string; size?: number; label?: string }) {
  const { size: n, d } = useMemo(() => qrPath(value), [value]);
  const quiet = 4;
  const box = n + quiet * 2;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label ?? 'QR'}
      style={{ alignSelf: 'center', borderRadius: 14, overflow: 'hidden', backgroundColor: '#FFFFFF' }}
    >
      <Svg width={size} height={size} viewBox={`${-quiet} ${-quiet} ${box} ${box}`}>
        <Rect x={-quiet} y={-quiet} width={box} height={box} fill="#FFFFFF" />
        <Path d={d} fill="#141C33" />
      </Svg>
    </View>
  );
}
