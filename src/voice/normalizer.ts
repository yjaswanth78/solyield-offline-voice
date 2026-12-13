const UNIT_MAP: Array<[RegExp, string]> = [
  [/\bkWh\b/g, 'kilowatt hours'],
  [/\bkWp\b/g, 'kilowatt peak'],
  [/\bkW\b/g, 'kilowatts'],
  [/\bMWp\b/g, 'megawatt peak'],
  [/\bMW\b/g, 'megawatts'],
  [/\bVDC\b/g, 'volts D C'],
  [/\bVAC\b/g, 'volts A C'],
  [/\bSOC\b/g, 'state of charge'],
  [/\bMPPT\b/g, 'M P P T'],
  [/\bBESS\b/g, 'B E S S'],
  [/%/g, ' percent'],
];

export function normalizeForSpeech(input: string): string {
  let text = input;

  // 1. Strip Markdown symbols (*, _, `) while keeping words
  text = text.replace(/[*_`~#]+/g, '');

  // 2. Expand currency like INR 12,500 or USD 150 / $150
  text = text.replace(/\bINR\s*([\d,]+(?:\.\d+)?)/gi, '$1 rupees');
  text = text.replace(/(?:\bUSD\s*|\$)([\d,]+(?:\.\d+)?)/gi, '$1 dollars');

  // 3. Preserve leading-zero numbers (e.g. alarm 039 -> alarm zero three nine)
  text = text.replace(/\b(0\d+)\b/g, (match) =>
    match
      .split('')
      .map((d) => (d === '0' ? 'zero' : d))
      .join(' ')
  );

  // 4. Protect hyphenated IDs like PV-1024 or BESS-07
  text = text.replace(/\b([A-Z]{2,})-(\d+)\b/g, (_, prefix, num) => {
    const letters = prefix.split('').join(' ');
    const digits = num.split('').join(' ');
    return `${letters} dash ${digits}`;
  });

  // 5. Speak negative signs clearly (e.g. -2.5 -> minus 2.5)
  text = text.replace(/(^|\s)-(\d+(?:\.\d+)?)/g, '$1minus $2');

  // 6. Expand technical units (longest tokens first)
  for (const [pattern, spoken] of UNIT_MAP) {
    text = text.replace(pattern, spoken);
  }

  return text.replace(/\s+/g, ' ').trim();
}

export function splitIntoSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}