import type { AgentAdapter } from './types';

interface SessionState {
  lastTopic: string;
  lastSite: string;
}

const SOLAR_GLOSSARY: Array<{ keywords: string[]; answer: string }> = [
  {
    keywords: ['mppt'],
    answer:
      'MPPT (Maximum Power Point Tracking) is the inverter circuit that continuously adjusts voltage and current to extract maximum power from solar PV strings.',
  },
  {
    keywords: ['bess', 'battery storage'],
    answer:
      'BESS stands for Battery Energy Storage System. It stores excess solar energy and discharges power (shown as negative kW) when needed.',
  },
  {
    keywords: ['soc', 'state of charge'],
    answer:
      'SOC (State of Charge) is the battery level expressed as a percentage from 0% (empty) to 100% (full).',
  },
  {
    keywords: ['kwp', 'mwp', 'rated capacity'],
    answer:
      'kWp (kilowatt peak) and MWp (megawatt peak) measure the rated peak capacity of a solar plant under standard test conditions, whereas kW is instantaneous power and kWh is energy over time.',
  },
  {
    keywords: ['vdc', 'vac', 'voltage'],
    answer:
      'VDC is direct-current voltage from solar PV strings or batteries, while VAC is alternating-current voltage on the inverter output or grid side.',
  },
  {
    keywords: ['inverter'],
    answer:
      'A solar inverter converts DC power (VDC) from PV panels into grid-compatible AC power (VAC) and tracks string performance via MPPT.',
  },
];

export class MockSolarAgent implements AgentAdapter {
  private sessions = new Map<string, SessionState>();

  async sendMessage(input: {
    sessionId: string;
    message: string;
  }): Promise<{ response: string; sessionId: string }> {
    const msg = input.message.toLowerCase();
    const state = this.sessions.get(input.sessionId) ?? {
      lastTopic: 'general',
      lastSite: 'PV-1024',
    };

    let response = '';

    // 1. Check Glossary / "What is ..." questions
    const isDefinitionQuestion =
      msg.includes('what is') ||
      msg.includes('explain') ||
      msg.includes('meaning') ||
      msg.includes('difference');

    if (isDefinitionQuestion) {
      for (const entry of SOLAR_GLOSSARY) {
        if (entry.keywords.some((k) => msg.includes(k))) {
          response = entry.answer;
          break;
        }
      }
      if (!response && msg.includes('kw') && msg.includes('kwh')) {
        response =
          'kW (kilowatts) measures instantaneous power at a moment, while kWh (kilowatt hours) measures total energy generated or consumed over time.';
      }
    }

    // 2. Site & Fault Diagnostics (if not answered by glossary)
    if (!response) {
      if (msg.includes('dollar') || msg.includes('usd')) {
        state.lastTopic = 'cost';
        response =
          'Estimated service visit cost is USD 150 (equivalent to INR 12,500) scheduled for 09:15 AM IST.';
      } else if (
        msg.includes('cost') ||
        msg.includes('bill') ||
        msg.includes('inr') ||
        msg.includes('price')
      ) {
        state.lastTopic = 'cost';
        response =
          'Estimated service visit cost is INR 12,500 scheduled for 09:15 AM IST.';
      } else if (
        msg.includes('alarm') ||
        msg.includes('039') ||
        msg.includes('fault') ||
        msg.includes('error')
      ) {
        state.lastTopic = 'alarm';
        response =
          'Alarm 039 is active on inverter 2 at site PV-1024. **Do not restart** until DC isolation is verified.';
      } else if (
        msg.includes('next') ||
        msg.includes('what should i do') ||
        msg.includes('safe') ||
        msg.includes('restart')
      ) {
        if (state.lastTopic === 'alarm') {
          response =
            'Step 1: Lock out AC and DC breakers. Step 2: Verify 0 VDC on MPPT 2 string 1 before opening the combiner box.';
        } else {
          response =
            'Verify inverter telemetry at site PV-1024 and confirm string voltage is within 600 VDC to 650 VDC.';
        }
      } else if (
        msg.includes('generation') ||
        msg.includes('yesterday') ||
        msg.includes('kwh') ||
        msg.includes('yield')
      ) {
        state.lastTopic = 'generation';
        response =
          'Site PV-1024 generated 125.4 kWh yesterday, compared to the expected 140 kWh. Peak output was 48.2 kW.';
      } else if (
        msg.includes('mppt') ||
        msg.includes('string') ||
        msg.includes('vdc')
      ) {
        state.lastTopic = 'mppt';
        response =
          'MPPT 2 string 1 is at 620 VDC, while string 2 is at 615 VDC. Both strings are balanced.';
      } else if (
        msg.includes('battery') ||
        msg.includes('soc') ||
        msg.includes('bess') ||
        msg.includes('discharge')
      ) {
        state.lastTopic = 'bess';
        state.lastSite = 'BESS-07';
        response =
          'BESS-07 state of charge is 85%, currently discharging at -2.5 kW.';
      } else if (
        msg.includes('grid') ||
        msg.includes('export') ||
        msg.includes('import') ||
        msg.includes('meter')
      ) {
        state.lastTopic = 'grid';
        response =
          'Grid meter at PV-1024 shows 18.4 kW export at 230 VAC. Always verify meter sign convention on-site.';
      } else if (
        msg.includes('clean') ||
        msg.includes('dust') ||
        msg.includes('maintenance')
      ) {
        state.lastTopic = 'maintenance';
        response =
          'Panel cleaning for PV-1024 is scheduled for 06:30 AM IST before peak irradiance.';
      } else {
        response = `No matching offline record for "${input.message}". Ask about ${state.lastSite} generation, alarm 039, MPPT voltage, BESS-07 SOC, grid export, service cost (INR/USD), or ask "What is MPPT / BESS / kWp?".`;
      }
    }

    this.sessions.set(input.sessionId, state);
    return { response, sessionId: input.sessionId };
  }
}
