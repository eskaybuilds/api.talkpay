// From ADR verify-email-at-sign-up-and-re-verify-sensitive-actions: 6 digits, 10 minutes, 3 tries.
export const VERIFICATION_CODE_TTL_MS = 10 * 60 * 1000;
export const VERIFICATION_CODE_MAX_ATTEMPTS = 3;
