export function sanitizePhoneForTel(phone: string): string | null {
  const trimmed = phone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 3) return null;
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Returns a safe, dialable `tel:` URI for native anchor links (`<a href="tel:...">`),
 * or `null` when the phone number is empty or invalid.
 * Prefer native `<a href={uri}>` elements on mobile/Android so the OS dialer opens reliably.
 */
export function buildTelUri(rawPhone: string): string | null {
  const sanitized = sanitizePhoneForTel(rawPhone);
  return sanitized ? `tel:${sanitized}` : null;
}

export interface DialerLaunchResult {
  launched: boolean;
  sanitizedPhone: string | null;
  launchedAt: string;
}

/**
 * Opens the device's phone dialer with a sanitized `tel:` URI.
 * Launching the OS dialer does NOT confirm that a call was actually placed or connected;
 * callers must ask the user for explicit confirmation.
 */
export function openPhoneDialer(rawPhone: string): DialerLaunchResult {
  const sanitized = sanitizePhoneForTel(rawPhone);
  const launchedAt = new Date().toISOString();
  if (!sanitized || typeof document === 'undefined') {
    return { launched: false, sanitizedPhone: null, launchedAt };
  }

  const link = document.createElement('a');
  link.href = `tel:${sanitized}`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return { launched: true, sanitizedPhone: sanitized, launchedAt };
}
