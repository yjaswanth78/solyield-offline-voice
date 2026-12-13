export interface BenchmarkScript {
  id: string;
  label: string;
  reference: string;
}

export const BENCHMARK_SCRIPTS: BenchmarkScript[] = [
  {
    id: 'A01',
    label: 'A01 — Generation Report (PV-1024, kWh)',
    reference: 'Site PV-1024 generated 125.4 kWh yesterday versus 140 kWh expected.',
  },
  {
    id: 'A02',
    label: 'A02 — Alarm 039 & Safety Negation',
    reference: 'Alarm 039 is active on inverter 2. Do not restart until DC isolation is verified.',
  },
  {
    id: 'A03',
    label: 'A03 — MPPT String Voltage (VDC)',
    reference: 'MPPT 2 string 1 voltage is 620 VDC and string 2 is 615 VDC.',
  },
  {
    id: 'A04',
    label: 'A04 — Battery SOC & Negative Power',
    reference: 'BESS-07 state of charge is 85% and discharging at -2.5 kW.',
  },
];

function normalizeForWer(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\w\s.%-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Standard Word Error Rate (Levenshtein distance on word tokens).
 * Used strictly post-inference to evaluate ASR accuracy.
 */
export function computeWer(reference: string, hypothesis: string): {
  werPercent: number;
  edits: number;
  refWords: number;
} {
  const ref = normalizeForWer(reference);
  const hyp = normalizeForWer(hypothesis);

  const n = ref.length;
  const m = hyp.length;
  if (n === 0) return { werPercent: 0, edits: 0, refWords: 0 };

  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array(m + 1).fill(0)
  );
  for (let i = 0; i <= n; i++) dp[i][0] = i;
  for (let j = 0; j <= m; j++) dp[0][j] = j;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }

  const edits = dp[n][m];
  const werPercent = Math.round((edits / n) * 1000) / 10;
  return { werPercent, edits, refWords: n };
}
