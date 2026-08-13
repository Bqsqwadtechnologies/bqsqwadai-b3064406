/**
 * Browser-side referral capture.
 *
 * A visitor who lands on /ref/<code> only has the code stored locally; the
 * actual attribution happens on the server after the account exists.
 */
const KEY = "bq_referral_code";

export function storePendingReferral(code: string): void {
  try {
    if (code) localStorage.setItem(KEY, code.trim().toUpperCase().slice(0, 32));
  } catch {
    /* private mode — nothing to do */
  }
}

export function readPendingReferral(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearPendingReferral(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
