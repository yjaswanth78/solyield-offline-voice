import { normalizeForSpeech, splitIntoSentences } from './normalizer';
import { extractCriticalTokens, formatSolarUnits } from './postProcessor';

export interface SelfTestResult {
  name: string;
  passed: boolean;
  actual: string;
  expected: string;
}

export function runVoiceDiagnostics(): SelfTestResult[] {
  const results: SelfTestResult[] = [];

  const check = (name: string, actual: string, expectedSubstring: string) => {
    results.push({
      name,
      passed: actual.includes(expectedSubstring),
      actual,
      expected: `Contains "${expectedSubstring}"`,
    });
  };

  check(
    'Longest unit first (kWh vs kW)',
    normalizeForSpeech('125.4 kWh at 48.2 kW'),
    '125.4 kilowatt hours at 48.2 kilowatts'
  );
  check(
    'Preserve leading zero (alarm 039)',
    normalizeForSpeech('Alarm 039 active'),
    'zero 3 9'
  );
  check(
    'Protect identifier (PV-1024)',
    normalizeForSpeech('Site PV-1024'),
    'P V dash 1 0 2 4'
  );
  check(
    'Negative sign (-2.5 kW)',
    normalizeForSpeech('Discharging at -2.5 kW'),
    'minus 2.5 kilowatts'
  );
  check(
    'Strip Markdown (**Do not restart**)',
    normalizeForSpeech('**Do not restart**'),
    'Do not restart'
  );
  check(
    'Currency (INR & USD)',
    normalizeForSpeech('INR 12,500 or USD 150'),
    '12,500 rupees or 150 dollars'
  );
  check(
    'No overcorrection on everyday "string"',
    normalizeForSpeech('I bought a piece of string'),
    'I bought a piece of string'
  );
  check(
    'Conservative ASR unit formatting',
    formatSolarUnits('Generated 125.4 kilowatt hours at 620 volts dc'),
    '125.4 kWh at 620 VDC'
  );

  const tokens = extractCriticalTokens('Site PV-1024 alarm 039 -2.5 kW do not restart');
  results.push({
    name: 'Safety & numeric token extraction',
    passed: tokens.length >= 4,
    actual: `${tokens.length} tokens (${tokens.map((t) => t.kind).join(', ')})`,
    expected: 'At least 4 tokens (id, alarm, measurement, safety)',
  });

  const sentences = splitIntoSentences('First sentence. Second sentence!');
  results.push({
    name: 'Streaming sentence splitter',
    passed: sentences.length === 2,
    actual: `${sentences.length} sentences`,
    expected: '2 sentences',
  });

  return results;
}
