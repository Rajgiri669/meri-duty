import type { MonthKey } from './time.ts';
import type { Payroll } from './types.ts';

export function payrollId(empId: string, month: MonthKey): string {
  return `${empId}_${month}`;
}

/** Advance already taken out of this month's salary, in rupees. */
export function advanceTotal(p: Payroll | null | undefined): number {
  if (!p) return 0;
  return p.advances.reduce((sum, a) => sum + (Number.isFinite(a.amount) ? a.amount : 0), 0);
}

/** What is still to be handed over: the month's salary after cuts, less any advance. Whole rupees. */
export function amountDue(net: number, p: Payroll | null | undefined): number {
  return Math.max(0, Math.round(net) - Math.round(advanceTotal(p)));
}
