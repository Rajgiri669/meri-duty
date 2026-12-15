import qrcode from 'qrcode-generator';

/**
 * Turns text into a QR code, as one SVG path on a grid of `size` × `size` squares
 * (dark squares only, each 1 unit wide). Draw it with a quiet border of 4 squares around it.
 */
export function qrPath(text: string): { size: number; d: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let d = '';
  for (let row = 0; row < size; row++) {
    let col = 0;
    while (col < size) {
      if (!qr.isDark(row, col)) {
        col++;
        continue;
      }
      let run = 1;
      while (col + run < size && qr.isDark(row, col + run)) run++;
      d += `M${col} ${row}h${run}v1h-${run}z`;
      col += run;
    }
  }
  return { size, d };
}
