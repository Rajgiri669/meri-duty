// UPI addresses and the text inside a UPI payment QR.
//
// A personal payment QR from PhonePe, Google Pay, Paytm or BHIM holds a link like
//   upi://pay?pa=rahul@okhdfcbank&pn=Rahul%20Kumar
// where `pa` is the UPI address money is sent to and `pn` is the person's name.
// The app only reads and shows these. Paying always happens in the admin's own UPI app.

export type UpiInfo = { upiId: string; name: string };

/** 'rahul.k@okhdfcbank', '9876543210@ybl'. The part after @ has no dot, which is what tells it from an email. */
export function isValidUpiId(text: string): boolean {
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(text.trim());
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' '));
  } catch {
    return part;
  }
}

/** Reads a scanned QR's text, or a UPI address typed by hand. Null if it is neither. */
export function parseUpi(text: string): UpiInfo | null {
  const raw = text.trim();
  if (/^upi:\/\/pay\?/i.test(raw)) {
    const fields: Record<string, string> = {};
    for (const pair of raw.slice(raw.indexOf('?') + 1).split('&')) {
      const eq = pair.indexOf('=');
      if (eq > 0) fields[pair.slice(0, eq).toLowerCase()] = decode(pair.slice(eq + 1)).trim();
    }
    const pa = fields.pa ?? '';
    if (!isValidUpiId(pa)) return null;
    return { upiId: pa.toLowerCase(), name: (fields.pn ?? '').replace(/\s+/g, ' ').slice(0, 60) };
  }
  if (isValidUpiId(raw)) return { upiId: raw.toLowerCase(), name: '' };
  return null;
}

function enc(text: string): string {
  // UPI apps expect the @ of the address as it is.
  return encodeURIComponent(text).replace(/%40/g, '@');
}

/**
 * The link that opens a UPI app with the payee (and amount, if any) already filled in.
 * It is also what the on-screen QR holds, so another phone can scan and pay.
 */
export function upiPayUrl(to: { upiId: string; name: string; amount?: number; note?: string }): string {
  let url = `upi://pay?pa=${enc(to.upiId)}&pn=${enc(to.name || to.upiId)}`;
  if (to.amount != null && to.amount > 0) url += `&am=${to.amount.toFixed(2)}`;
  url += '&cu=INR';
  if (to.note) url += `&tn=${enc(to.note.slice(0, 50))}`;
  return url;
}
