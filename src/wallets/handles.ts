// Design board 3–4: "3 to 30 characters · lowercase letters, numbers and hyphens".
// Agreed 2026-12-05: no leading, trailing or doubled hyphen, so `ada--okafor` and `-ada` can't shadow `ada-okafor`.
export const HANDLE_MIN_LENGTH = 3;
export const HANDLE_MAX_LENGTH = 30;
const HANDLE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Always read as taken: a user called @support or @paystack could impersonate support or a payment provider.
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  'talkpay',
  'support',
  'help',
  'admin',
  'security',
  'official',
  'team',
  'system',
  'korapay',
  'paystack',
  'flutterwave',
]);

// The app shows "@" without it being typed; tolerate it, surrounding spaces and capitals anyway.
export const normaliseHandle = (input: string): string =>
  input.trim().replace(/^@/, '').toLowerCase();

export const isValidHandle = (handle: string): boolean =>
  handle.length >= HANDLE_MIN_LENGTH &&
  handle.length <= HANDLE_MAX_LENGTH &&
  HANDLE_PATTERN.test(handle);

export const isReservedHandle = (handle: string): boolean =>
  RESERVED_HANDLES.has(handle);

const slugify = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const fitLength = (handle: string): string =>
  handle.slice(0, HANDLE_MAX_LENGTH).replace(/-+$/, '');

// Candidates in order of preference, all valid and unreserved; the caller filters out the taken ones.
// Mirrors the design's examples for "@ada" taken: @ada-okafor-ng, @adaokafor, @ada-o.
export const handleSuggestionCandidates = (
  requested: string,
  displayName: string,
): string[] => {
  const name = slugify(displayName);
  const parts = name.split('-').filter(Boolean);
  const base = isValidHandle(requested) ? requested : name;

  const raw = [
    name,
    `${name}-ng`,
    name.replace(/-/g, ''),
    parts.length > 1 ? `${parts[0]}-${parts[parts.length - 1][0]}` : '',
    `${base}-ng`,
    base.replace(/-/g, ''),
    ...[1, 2, 3, 7, 9].map((n) => `${base}${n}`),
  ];

  const seen = new Set<string>([requested]);
  return raw.map(fitLength).filter((h) => {
    if (seen.has(h) || !isValidHandle(h) || isReservedHandle(h)) return false;
    seen.add(h);
    return true;
  });
};
