import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

// A small set of line icons drawn for this app on a 24 × 24 grid.
type Shape = { p?: string[]; c?: [number, number, number][] };

const SHAPES = {
  duty: {
    p: ['M2.6 12S6.3 6.4 12 6.4 21.4 12 21.4 12 17.7 17.6 12 17.6 2.6 12 2.6 12z'],
    c: [[12, 12, 3.4]],
  },
  people: {
    p: ['M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6', 'M16 5.2a3.2 3.2 0 0 1 0 5.6', 'M17.6 14.4c2 .9 3.4 3 3.4 5.6'],
    c: [[9, 8, 3.2]],
  },
  report: {
    p: ['M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M9 8h6M9 12h6M9 16h3.5'],
  },
  settings: {
    p: ['M4 7h8.5M17.5 7H20M4 17h2.5M11.5 17H20'],
    c: [
      [15, 7, 2.3],
      [9, 17, 2.3],
    ],
  },
  chevLeft: { p: ['M15 5l-7 7 7 7'] },
  chevRight: { p: ['M9 5l7 7-7 7'] },
  back: { p: ['M19 12H5.5M11 6l-6 6 6 6'] },
  check: { p: ['M5 12.5l4.5 4.5L19 7.5'] },
  close: { p: ['M6 6l12 12M18 6L6 18'] },
  plus: { p: ['M12 5v14M5 12h14'] },
  send: { p: ['M21 3L10.5 13.5', 'M21 3l-6.5 18-4-7.5L3 9.5 21 3z'] },
  qr: {
    p: ['M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z', 'M14 14h2.4v2.4H14zM17.6 17.6H20V20h-2.4zM20 14v.6M14 19.4v.6'],
  },
  camera: {
    p: ['M4 8h3l1.5-2.2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z'],
    c: [[12, 13.2, 3.4]],
  },
  image: {
    p: ['M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M3.5 16.5l4.5-5 4 4 3-3 5.5 5.5'],
    c: [[15.5, 9.3, 1.2]],
  },
  copy: {
    p: ['M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'],
  },
  calendar: {
    p: ['M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M4 10h16M8 3v4M16 3v4'],
  },
  pin: {
    p: ['M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z'],
    c: [[12, 10.5, 2.3]],
  },
  bell: { p: ['M6 16v-5a6 6 0 0 1 12 0v5l1.5 2.2h-15L6 16z', 'M10 20.6a2.1 2.1 0 0 0 4 0'] },
  edit: { p: ['M4 20h4L19 9l-4-4L4 16v4z', 'M13.2 6.8l4 4'] },
  phone: {
    p: ['M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M11 18h2'],
  },
  clock: { p: ['M12 7.5V12l3 2'], c: [[12, 12, 8.5]] },
  alert: { p: ['M12 4.2L2.9 19.5h18.2L12 4.2z', 'M12 10v4.4M12 16.9v.2'] },
  rupee: { p: ['M7 5h10M7 9.5h10', 'M7 5h3.2a4.25 4.25 0 0 1 0 8.5H7l7.5 6.5'] },
  logout: { p: ['M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4', 'M10 8l-4 4 4 4M6 12h10'] },
  userPlus: { p: ['M3.5 20c0-3.3 2.7-6 6-6s6 2.7 6 6', 'M19 7.5v6M16 10.5h6'], c: [[9.5, 8, 3.2]] },
  grid: { p: ['M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'] },
  menu: { p: ['M4 7h16M4 12h16M4 17h16'] },
  wallet: {
    p: ['M4 7.5A1.5 1.5 0 0 1 5.5 6H18a1 1 0 0 1 1 1v2', 'M4 7.5V18a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1H5.5A1.5 1.5 0 0 1 4 7.5z'],
    c: [[16, 14, 1.2]],
  },
  leaf: { p: ['M5 19c0-8 5-13 14-14 0 9-5 14-14 14z', 'M5 19l8-8'] },
  user: { p: ['M5 20c0-3.6 3.1-6.2 7-6.2s7 2.6 7 6.2'], c: [[12, 8, 3.6]] },
  language: { p: ['M3.5 12h17', 'M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5s1.3-6.1 3.9-8.5z'], c: [[12, 12, 8.5]] },
} satisfies Record<string, Shape>;

export type IconName = keyof typeof SHAPES;

export function Icon({
  name,
  size = 22,
  color,
  stroke = 1.9,
}: {
  name: IconName;
  size?: number;
  color: string;
  stroke?: number;
}) {
  const shape: Shape = SHAPES[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {(shape.p ?? []).map((d, i) => (
        <Path key={`p${i}`} d={d} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {(shape.c ?? []).map(([cx, cy, r], i) => (
        <Circle key={`c${i}`} cx={cx} cy={cy} r={r} stroke={color} strokeWidth={stroke} />
      ))}
    </Svg>
  );
}
