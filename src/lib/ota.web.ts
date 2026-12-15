// A browser has no app file and no over-the-air updates. The preview pretends to hold the very
// first app file, so the "naya app aaya hai" card can be seen while building the screens.

import { USE_EMULATOR } from '../config';

export function installedAppCode(): number {
  return USE_EMULATOR ? 1 : 0;
}

export function usePendingUpdate(): boolean {
  return false;
}

export async function applyUpdate(): Promise<void> {}
