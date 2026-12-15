import type { DayRow, DayStatus, MonthSummary } from './attendance.ts';
import { dayTotals } from './attendance.ts';
import { t } from './i18n.ts';
import { advanceTotal, amountDue } from './payroll.ts';
import { dateKey, fmtCount, fmtDate, fmtDayMonth, fmtDur, fmtMoney, fmtMonth, fmtTime } from './time.ts';
import type { DateKey, MonthKey } from './time.ts';
import { SITES } from './types.ts';
import type { Payroll, Settings, SiteNo } from './types.ts';

export function statusLabel(s: DayStatus): string {
  switch (s) {
    case 'present':
      return t('Present');
    case 'half':
      return t('Half day');
    case 'absent':
      return t('Absent');
    case 'leave':
      return t('Paid chhutti');
    case 'off':
      return t('Weekly off');
    case 'holiday':
      return t('Chhutti ka din');
    case 'waiting':
      return t('Abhi nahi aaye');
    case 'na':
      return t('Kaam shuru nahi kiya tha');
    case 'future':
      return '-';
  }
}

/** A canteen's name, or '' when it is not known which canteen. */
export function siteName(s: Pick<Settings, 'siteNames'>, site: SiteNo | null | undefined): string {
  if (site == null) return '';
  return s.siteNames[site - 1]?.trim() || t('Canteen {n}', { n: site });
}

/** "Punch In: Urban Bistro" when someone punched in at the other canteen than their own; otherwise ''. */
export function awayLine(s: Pick<Settings, 'siteNames'>, home: SiteNo | null, inAt: SiteNo | null | undefined): string {
  return inAt != null && home != null && inAt !== home ? t('Punch In: {place}', { place: siteName(s, inAt) }) : '';
}

/**
 * Splits a list into one group per canteen, in canteen order. People whose canteen is not set come
 * last. With only one group, it comes back with no heading.
 */
export function bySite<T>(
  s: Pick<Settings, 'siteNames'>,
  items: T[],
  siteOf: (x: T) => SiteNo | null
): { title: string; items: T[] }[] {
  const keys: (SiteNo | null)[] = [...SITES, null];
  const groups = keys
    .map((k) => ({
      title: k == null ? t('Canteen nahi chuni') : siteName(s, k),
      items: items.filter((x) => siteOf(x) === k),
    }))
    .filter((g) => g.items.length > 0);
  return groups.length <= 1 ? [{ title: '', items }] : groups;
}

/** One line saying how long someone was outside the zone, or '' if never. */
export function outsideLine(row: DayRow): string {
  if (row.outCount === 0) return '';
  const base = t('Bahar: {count} baar, {dur}', { count: row.outCount, dur: fmtDur(row.outsideMin) });
  return row.outNow ? `${base} (${t('abhi bhi bahar')})` : base;
}

/** 'Chhutti 3 din: 2 free, 1 ka paisa kata', or '' when no leave was taken. */
export function leaveLine(s: MonthSummary): string {
  if (s.leaveUsed === 0) return '';
  // On a daily wage there is no allowance to spend: a day not worked is simply a day not paid.
  if (s.mode === 'day') return t('Nahi aaye {used} din (un dino ka paisa nahi)', { used: fmtCount(s.leaveUsed) });
  return t('Chhutti {used} din: {free} free, {cut} ka paisa kata', {
    used: fmtCount(s.leaveUsed),
    free: fmtCount(s.leaveFree),
    cut: fmtCount(s.cutDays),
  });
}

/**
 * Plain-text daily report, ready to send on WhatsApp.
 * Pass `nowMs` so that someone still working today reads "abhi duty par" rather than "Punch Out nahi kiya",
 * which is only true once the day is over.
 */
export function dailyReportText(
  key: DateKey,
  rows: DayRow[],
  canteenName: string,
  nowMs?: number,
  sites?: Pick<Settings, 'siteNames'>
): string {
  const isToday = nowMs != null && dateKey(nowMs) === key;
  const tot = dayTotals(rows);
  const lines: string[] = [];
  lines.push(`*${canteenName} - ${fmtDate(key)}*`);
  const head = [
    t('Aaye: {n}/{total}', { n: tot.present + tot.half, total: tot.total }),
    t('Absent: {n}', { n: tot.absent + tot.waiting }),
    t('Late: {n}', { n: tot.late }),
  ];
  if (tot.leave) head.push(t('Paid chhutti: {n}', { n: tot.leave }));
  if (tot.off) head.push(t('Off: {n}', { n: tot.off }));
  lines.push(head.join(' | '));
  const groups = sites ? bySite(sites, rows, (r) => r.emp.site) : [{ title: '', items: rows }];
  for (const g of groups) {
    lines.push('');
    if (g.title) {
      const gt = dayTotals(g.items);
      lines.push(`*${g.title}* (${t('Aaye: {n}/{total}', { n: gt.present + gt.half, total: gt.total })})`);
    }
    for (const r of g.items) {
      const a = r.att;
      if (a?.inAt != null) {
        let line = `${r.emp.name}: Punch In ${fmtTime(a.inAt)}${r.late ? ` (${t('LATE')})` : ''}, `;
        line +=
          a.outAt != null
            ? `Punch Out ${fmtTime(a.outAt)}${r.early ? ` (${t('JALDI')})` : ''}`
            : isToday
              ? t('abhi duty par')
              : t('Punch Out nahi kiya');
        if (r.workedMin != null && a.outAt != null) line += ` (${fmtDur(r.workedMin)})`;
        const away = sites ? awayLine(sites, r.emp.site, a.site) : '';
        if (away) line += ` | ${away}`;
        if (r.status === 'half') line += ` - ${t('HALF DAY')}`;
        if (r.status === 'absent') line += ` - ${t('ABSENT (admin)')}`;
        const out = outsideLine(r);
        if (out) line += ` | ${out}`;
        if (a.gapMin > 0) line += ` | ${t('Signal band: {dur}', { dur: fmtDur(a.gapMin) })}`;
        if (a.mock) line += ` | ${t('NAKLI LOCATION')}`;
        lines.push(line);
      } else {
        lines.push(`${r.emp.name}: ${statusLabel(r.status)}`);
      }
    }
  }
  return lines.join('\n');
}

type Payrolls = Record<string, Payroll | undefined>;

function runningNote(summaries: MonthSummary[]): string[] {
  return summaries.some((s) => s.running) ? [`(${t('Mahina abhi chal raha hai - aaj tak ka hisaab')})`] : [];
}

function countsLine(s: MonthSummary): string {
  const parts = [
    `${t('Present')} ${s.present}`,
    `${t('Half')} ${s.half}`,
    `${t('Absent')} ${s.absent}`,
  ];
  if (s.leave) parts.push(`${t('Paid chhutti')} ${s.leave}`);
  if (s.off + s.holiday) parts.push(`${t('Off')} ${s.off + s.holiday}`);
  if (s.late) parts.push(`${t('Late')} ${s.late}`);
  return parts.join(' | ');
}

/** Plain-text monthly salary report. */
export function monthlyReportText(
  month: MonthKey,
  summaries: MonthSummary[],
  canteenName: string,
  payrolls: Payrolls = {},
  sites?: Pick<Settings, 'siteNames'>
): string {
  const lines: string[] = [];
  lines.push(`*${canteenName} - ${t('{month} salary report', { month: fmtMonth(month) })}*`);
  lines.push(...runningNote(summaries));
  let total = 0;
  let advance = 0;
  let due = 0;
  const groups = sites ? bySite(sites, summaries, (s) => s.emp.site) : [{ title: '', items: summaries }];
  for (const g of groups) {
    lines.push('');
    if (g.title) {
      const sum = g.items.reduce((n, s) => n + Math.round(s.net), 0);
      lines.push(`*${g.title}* (${t('{n} log, salary {amount}', { n: g.items.length, amount: fmtMoney(sum) })})`);
    }
    for (const s of g.items) {
    const p = payrolls[s.emp.id];
    const adv = advanceTotal(p);
    total += Math.round(s.net);
    advance += adv;
    if (!p?.paid) due += amountDue(s.net, p);
    lines.push(`${s.emp.name} (${fmtMoney(s.emp.salary)})`);
    lines.push(`  ${countsLine(s)}`);
    const leave = leaveLine(s);
    if (leave) lines.push(`  ${leave}`);
    if (s.outsideMin > 0) lines.push(`  ${t('Bahar: {dur}', { dur: fmtDur(s.outsideMin) })}`);
    lines.push(
      s.mode === 'day'
        ? `  ${t('{n} din ki salary | Bana: {net}', { n: fmtCount(s.paidDays), net: fmtMoney(s.net) })}`
        : `  ${t('Kata: {cut} | Bana: {net}', { cut: fmtMoney(s.deduction), net: fmtMoney(s.net) })}`
    );
    if (adv > 0) {
      lines.push(`  ${t('Advance: {adv} | Dena baaki: {due}', { adv: fmtMoney(adv), due: fmtMoney(amountDue(s.net, p)) })}`);
    }
    if (p?.paid) lines.push(`  ${t('Salary de di: {date}', { date: fmtDayMonth(dateKey(p.paid.at)) })}`);
    }
  }
  lines.push('');
  lines.push(t('Kul salary: {amount}', { amount: fmtMoney(total) }));
  if (advance > 0) lines.push(t('Advance diya: {amount}', { amount: fmtMoney(advance) }));
  if (due !== total) lines.push(t('Abhi dena baaki: {amount}', { amount: fmtMoney(due) }));
  return lines.join('\n');
}

/**
 * Who is to be paid how much, with the UPI or bank details needed to pay each one.
 * The app never moves money itself; the admin pays from their own UPI or bank app using this list.
 */
export function paymentListText(
  month: MonthKey,
  summaries: MonthSummary[],
  canteenName: string,
  payrolls: Payrolls = {},
  sites?: Pick<Settings, 'siteNames'>
): string {
  const lines: string[] = [];
  lines.push(`*${canteenName} - ${t('{month} salary payment list', { month: fmtMonth(month) })}*`);
  lines.push(...runningNote(summaries));
  lines.push('');
  let total = 0;
  // In canteen order, so that each canteen's people stand together; numbered straight through.
  const groups = sites ? bySite(sites, summaries, (s) => s.emp.site) : [{ title: '', items: summaries }];
  groups.flatMap((g) => g.items).forEach((s, i) => {
    const g = groups.find((x) => x.items[0] === s);
    if (g?.title) lines.push(`*${g.title}*`);
    const p = payrolls[s.emp.id];
    const due = amountDue(s.net, p);
    if (p?.paid) {
      lines.push(`${i + 1}. ${s.emp.name} - ${fmtMoney(p.paid.amount)} (${t('de di')})`);
      return;
    }
    total += due;
    lines.push(`${i + 1}. ${s.emp.name} - ${fmtMoney(due)}`);
    if (s.emp.upiId) lines.push(`   UPI: ${s.emp.upiId}`);
    if (s.emp.accountNumber) {
      lines.push(`   ${s.emp.bankName} | A/C ${s.emp.accountNumber} | IFSC ${s.emp.ifsc}`);
    }
    if (!s.emp.upiId && !s.emp.accountNumber) lines.push(`   ${t('Cash (bank account ya UPI nahi diya)')}`);
  });
  lines.push('');
  lines.push(t('Kul dena: {amount}', { amount: fmtMoney(total) }));
  return lines.join('\n');
}

/** One employee's salary slip for a month, to send to them on WhatsApp. */
export function salarySlipText(s: MonthSummary, p: Payroll | null | undefined, canteenName: string): string {
  const adv = advanceTotal(p);
  const lines: string[] = [];
  lines.push(`*${canteenName} - ${t('{month} salary slip', { month: fmtMonth(s.month) })}*`);
  if (s.running) lines.push(`(${t('Mahina abhi chal raha hai - aaj tak ka hisaab')})`);
  lines.push(s.emp.name);
  lines.push('');
  lines.push(countsLine(s));
  const leave = leaveLine(s);
  if (leave) lines.push(leave);
  lines.push('');
  if (s.mode === 'day') {
    lines.push(`${t('Ek din ka')}: ${fmtMoney(s.dayRate)}`);
    lines.push(`${t('Kitne din ki salary')}: ${fmtCount(s.paidDays)}`);
  } else {
    lines.push(`${t('Salary')}: ${fmtMoney(s.emp.salary)}`);
    if (s.deduction > 0) lines.push(`${t('Chhutti ka kata')}: -${fmtMoney(s.deduction)}`);
  }
  lines.push(`${t('Bana')}: ${fmtMoney(s.net)}`);
  if (adv > 0) lines.push(`${t('Advance liya')}: -${fmtMoney(adv)}`);
  if (p?.paid) {
    lines.push(`*${t('Diya')}: ${fmtMoney(p.paid.amount)}* (${fmtDayMonth(dateKey(p.paid.at))})`);
  } else {
    lines.push(`*${t('Dena baaki')}: ${fmtMoney(amountDue(s.net, p))}*`);
  }
  return lines.join('\n');
}

/**
 * Links that open WhatsApp with `text` already typed, to the given 10-digit Indian mobile number,
 * or (with no number) on WhatsApp's own "choose a chat" screen. Sending is always the person's own tap.
 */
export function whatsAppLinks(text: string, mobile10: string): { app: string; web: string } {
  const q = encodeURIComponent(text);
  const phone = /^\d{10}$/.test(mobile10) ? `91${mobile10}` : '';
  return {
    app: phone ? `whatsapp://send?phone=${phone}&text=${q}` : `whatsapp://send?text=${q}`,
    web: phone ? `https://wa.me/${phone}?text=${q}` : `https://wa.me/?text=${q}`,
  };
}
