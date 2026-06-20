/*
 * Bazeries cipher — a two-stage cipher devised by the French cryptanalyst
 * Étienne Bazeries (1846–1931). A single secret NUMBER drives both stages:
 *
 *   1. Transposition. The plaintext is cut into runs whose lengths are the
 *      successive digits of the number (cycled), and each run is reversed.
 *      With key 23 the stream is split 2, 3, 2, 3, … and every group flipped.
 *
 *   2. Substitution. Two 5×5 squares (I/J merged, 25 letters) are laid side by
 *      side. Square 1 is the plain alphabet written DOWN the columns; square 2
 *      is keyed by the number SPELLED OUT in words (23 → "TWENTYTHREE") and
 *      written ACROSS the rows. Each transposed letter is found in square 1 and
 *      replaced by the letter at the same cell of square 2.
 *
 * The two squares' opposite fill directions (square 1 by column, square 2 by
 * row) are intrinsic to the classic definition — they are exactly what makes
 * the canonical vector DCODE / 23 → DLSLO come out right. Decoding runs the two
 * stages in reverse: un-substitute (square 2 → square 1), then re-group and
 * reverse (reversal is its own inverse), recovering the plaintext.
 *
 * Like the other coordinate ciphers, non-letters are dropped and J is folded
 * onto I, so the cipher works on the 25-letter alphabet only.
 *
 * Dependency-free TypeScript. Powers the free in-browser decoder at
 * https://textmachine.org/en/text-tools/bazeries-cipher
 */

export type Direction = "encode" | "decode";

/** 25-letter alphabet, I/J merged (no J). The cell index is 0..24, row-major. */
export const ALPHABET = "ABCDEFGHIKLMNOPQRSTUVWXYZ";

/** Default key: the canonical teaching number (spells to "TWENTYTHREE"). */
export const DEFAULT_NUMBER = "23";

/** Upper bound on the key so a hostile input can't request a 50-digit spelling. */
export const MAX_NUMBER = 999999;

/**
 * Parse a raw key field into the canonical integer key, or null when it is not a
 * usable Bazeries number. Digits only; leading zeros are dropped (the key is the
 * NUMBER, so "023" === 23); 0 and out-of-range values are rejected because a
 * key needs at least one non-zero digit to make transposition groups advance.
 */
export function numberValue(raw: string): number | null {
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits === "") return null;
  const n = Number(digits);
  if (!Number.isInteger(n) || n < 1 || n > MAX_NUMBER) return null;
  return n;
}

/** Whether a raw key field holds a valid Bazeries number. */
export function checkNumber(raw: string): boolean {
  return numberValue(raw) !== null;
}

const ONES = [
  "", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN",
  "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN", "SEVENTEEN",
  "EIGHTEEN", "NINETEEN",
];
const TENS = ["", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY"];

function spellBelow1000(n: number): string {
  let s = "";
  if (n >= 100) {
    s += ONES[Math.floor(n / 100)] + "HUNDRED";
    n %= 100;
  }
  if (n >= 20) {
    s += TENS[Math.floor(n / 10)];
    n %= 10;
    if (n) s += ONES[n];
  } else if (n > 0) {
    s += ONES[n];
  }
  return s;
}

/**
 * The number written in English words, letters only, upper-cased — this is the
 * keyword for square 2. 23 → "TWENTYTHREE", 1000 → "ONETHOUSAND". Defined for
 * 1..MAX_NUMBER (callers validate first); 0 maps to "ZERO" as a safe fallback.
 */
export function spellNumber(n: number): string {
  if (n === 0) return "ZERO";
  let s = "";
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  if (thousands) s += spellBelow1000(thousands) + "THOUSAND";
  if (rest) s += spellBelow1000(rest);
  return s;
}

/** The successive digits of the key (e.g. 203 → [2, 0, 3]). */
export function numberDigits(n: number): number[] {
  return String(n).split("").map((d) => Number(d));
}

/** Keep only 25-alphabet letters (folding J→I), upper-cased, de-duplicated. */
export function dedupeKey(raw: string): string {
  const seen = new Set<string>();
  let out = "";
  for (const ch of raw.toUpperCase().replace(/J/g, "I")) {
    if (ALPHABET.includes(ch) && !seen.has(ch)) {
      seen.add(ch);
      out += ch;
    }
  }
  return out;
}

/**
 * Square 1: the plain 25-letter alphabet written DOWN the columns, stored as a
 * 25-char row-major string (so the cell at row r, col c is index r*5+c). Reading
 * the rows gives A F L Q V / B G M R W / … — the column-wise fill.
 */
export function buildGrid1(): string {
  let g = "";
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) g += ALPHABET[c * 5 + r];
  return g;
}

/**
 * Square 2: keyword (the spelled-out number, de-duplicated) followed by the
 * remaining letters in alphabet order, written ACROSS the rows. Already row-major,
 * so the deduped order string IS the square.
 */
export function buildGrid2(keyword: string): string {
  const key = dedupeKey(keyword);
  let order = key;
  for (const ch of ALPHABET) if (!key.includes(ch)) order += ch;
  return order;
}

/** Strip to the 25-letter alphabet: upper-case, J→I, drop everything else. */
export function cleanText(text: string): string {
  let out = "";
  for (const ch of text.toUpperCase().replace(/J/g, "I")) {
    if (ALPHABET.includes(ch)) out += ch;
  }
  return out;
}

/** Split into cyclic groups sized by the key digits (0 → a full group of 10). */
function groupSizes(digits: number[]): number[] {
  return digits.map((d) => (d === 0 ? 10 : d));
}

/**
 * The transposition stage: cut the text into runs whose lengths cycle through
 * the key digits and reverse each run. It is its own inverse for a fixed key
 * (reversing the same groups twice restores the text), so decoding reuses it.
 */
export function transpose(text: string, digits: number[]): string {
  const sizes = groupSizes(digits);
  if (sizes.length === 0) return text;
  let out = "";
  let i = 0;
  let k = 0;
  while (i < text.length) {
    const sz = sizes[k % sizes.length];
    out += text.slice(i, i + sz).split("").reverse().join("");
    i += sz;
    k += 1;
  }
  return out;
}

/** Substitute each letter via its cell: find it in `from`, emit `to` at the same index. */
function substitute(text: string, from: string, to: string): string {
  let out = "";
  for (const ch of text) {
    const idx = from.indexOf(ch);
    out += idx >= 0 ? to[idx] : "?";
  }
  return out;
}

/**
 * Encipher (plaintext → ciphertext) or decipher (ciphertext → plaintext).
 *
 * Encode = transpose (reverse the key-digit groups) THEN substitute (square 1 →
 * square 2). Decode runs the inverse in reverse order: un-substitute (square 2 →
 * square 1) THEN transpose again (the group-reversal is an involution). Both
 * sides clean to the 25-letter alphabet first. Returns "" for an invalid key.
 */
export function applyBazeries(text: string, numberRaw: string, direction: Direction): string {
  const n = numberValue(numberRaw);
  if (n === null) return "";
  const cleaned = cleanText(text);
  if (cleaned === "") return "";
  const grid1 = buildGrid1();
  const grid2 = buildGrid2(spellNumber(n));
  const digits = numberDigits(n);
  if (direction === "encode") {
    return substitute(transpose(cleaned, digits), grid1, grid2);
  }
  return transpose(substitute(cleaned, grid2, grid1), digits);
}

/** Convenience wrapper: encipher plaintext with the given number key. */
export function encode(text: string, numberRaw: string = DEFAULT_NUMBER): string {
  return applyBazeries(text, numberRaw, "encode");
}

/** Convenience wrapper: decipher ciphertext with the given number key. */
export function decode(text: string, numberRaw: string = DEFAULT_NUMBER): string {
  return applyBazeries(text, numberRaw, "decode");
}

/** The two squares laid out as 5 rows of 5 letters, for a side-by-side display. */
export function gridRows(grid: string): string[][] {
  const rows: string[][] = [];
  for (let r = 0; r < 5; r++) rows.push([...grid.slice(r * 5, r * 5 + 5)]);
  return rows;
}
