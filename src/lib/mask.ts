/**
 * Masks contact details before any text leaves the server.
 * The masked text is what the model sees, what quotes are checked against and what the UI shows.
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// A run of digits, spaces, dots, dashes and brackets, optionally starting with +.
// It counts as a phone number only if it holds 10 to 13 digits.
const PHONE_CANDIDATE = /\+?\(?\d[\d\s().-]{8,18}\d/g;

export interface MaskResult {
  text: string;
  emails: number;
  phones: number;
}

export function maskContacts(input: string): MaskResult {
  let emails = 0;
  let phones = 0;
  let text = input.replace(EMAIL, () => {
    emails++;
    return "[email]";
  });
  text = text.replace(PHONE_CANDIDATE, (m) => {
    const digits = m.replace(/\D/g, "").length;
    // Dates like 2026-12-25 or 25/12/2026 have at most 8 digits, so they are left alone.
    if (digits < 10 || digits > 13) return m;
    phones++;
    return "[phone]";
  });
  return { text, emails, phones };
}
