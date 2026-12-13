/**
 * Conservative, transparent ASR post-processing.
 * Only formats unambiguous spoken unit phrases; never guesses or overwrites everyday words.
 */
export function formatSolarUnits(rawText: string): string {
  let text = rawText;

  text = text.replace(/\bkilowatt[- ]hours?\b/gi, 'kWh');
  text = text.replace(/\bkilowatt[- ]peak\b/gi, 'kWp');
  text = text.replace(/\bkilowatts?\b/gi, 'kW');
  text = text.replace(/\bmegawatt[- ]peak\b/gi, 'MWp');
  text = text.replace(/\bmegawatts?\b/gi, 'MW');
  text = text.replace(/\bvolts?\s+d\.?\s*c\.?\b/gi, 'VDC');
  text = text.replace(/\bvolts?\s+a\.?\s*c\.?\b/gi, 'VAC');
  text = text.replace(/\bstate of charge\b/gi, 'SOC');

  return text.replace(/\s+/g, ' ').trim();
}

export interface CriticalToken {
  kind: 'id' | 'alarm' | 'measurement' | 'safety';
  value: string;
}

/**
 * Extracts high-risk field tokens (IDs, leading-zero codes, signed measurements, negations)
 * so technicians can verify them at a glance before sending.
 */
export function extractCriticalTokens(text: string): CriticalToken[] {
  const tokens: CriticalToken[] = [];
  const seen = new Set<string>();

  const add = (kind: CriticalToken['kind'], value: string) => {
    const key = `${kind}:${value}`;
    if (!seen.has(key)) {
      seen.add(key);
      tokens.push({ kind, value });
    }
  };

  for (const m of text.matchAll(/\b[A-Z]{2,}-\d+\b/g)) {
    add('id', m[0]);
  }
  for (const m of text.matchAll(/\b(?:alarm|code|fault)\s+0\d+\b/gi)) {
    add('alarm', m[0]);
  }
  for (const m of text.matchAll(/[+-]?\d+(?:\.\d+)?\s*(?:kWh|kWp|kW|MWp|MW|VDC|VAC|%)\b/g)) {
    add('measurement', m[0]);
  }
  for (const m of text.matchAll(/\b(?:do not|don't|never|cannot|no)\s+\w+/gi)) {
    add('safety', m[0]);
  }

  return tokens;
}
