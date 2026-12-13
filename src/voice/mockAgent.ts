import type { AgentAdapter } from './types';

interface SessionState {
  lastTopic: string;
  lastSite: string;
}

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

    let response: string;

    if (msg.includes('dollar') || msg.includes('usd')) {
      state.lastTopic = 'cost';
      response =
        'Estimated service visit cost is USD 150 (equivalent to INR 12,500) scheduled for 09:15 AM IST.';
    } else if (msg.includes('cost') || msg.includes('bill') || msg.includes('inr') || msg.includes('price')) {
      state.lastTopic = 'cost';
      response =
        'Estimated service visit cost is INR 12,500 scheduled for 09:15 AM IST.';
    } else if (msg.includes('alarm') || msg.includes('039') || msg.includes('fault') || msg.includes('error')) {
      state.lastTopic = 'alarm';
      response =
        'Alarm 039 is active on inverter 2 at site PV-1024. **Do not restart** until DC isolation is verified.';
    } else if (msg.includes('next') || msg.includes('what should i do') || msg.includes('safe') || msg.includes('restart')) {
      if (state.lastTopic === 'alarm') {
        response =
          'Step 1: Lock out AC and DC breakers. Step 2: Verify 0 VDC on MPPT 2 string 1 before opening the combiner box.';
      } else {
        response =
          'Verify inverter telemetry at site PV-1024 and confirm string voltage is within 600 VDC to 650 VDC.';
      }
    } else if (msg.includes('generation') || msg.includes('yesterday') || msg.includes('kwh') || msg.includes('yield')) {
      state.lastTopic = 'generation';
      response =
        'Site PV-1024 generated 125.4 kWh yesterday, compared to the expected 140 kWh. Peak output was 48.2 kW.';
    } else if (msg.includes('mppt') || msg.includes('voltage') || msg.includes('vdc') || msg.includes('string')) {
      state.lastTopic = 'mppt';
      response =
        'MPPT 2 string 1 is at 620 VDC, while string 2 is at 615 VDC. Both strings are balanced.';
    } else if (msg.includes('battery') || msg.includes('soc') || msg.includes('bess') || msg.includes('discharge')) {
      state.lastTopic = 'bess';
      state.lastSite = 'BESS-07';
      response =
        'BESS-07 state of charge is 85%, currently discharging at -2.5 kW.';
    } else if (msg.includes('grid') || msg.includes('export') || msg.includes('import') || msg.includes('meter')) {
      state.lastTopic = 'grid';
      response =
        'Grid meter at PV-1024 shows 18.4 kW export at 230 VAC. Always verify meter sign convention on-site.';
    } else if (msg.includes('clean') || msg.includes('dust') || msg.includes('maintenance')) {
      state.lastTopic = 'maintenance';
      response =
        'Panel cleaning for PV-1024 is scheduled for 06:30 AM IST before peak irradiance.';
    } else {
      response = `No matching offline record for "${input.message}". Ask about ${state.lastSite} generation, alarm 039, MPPT voltage, BESS-07 SOC, grid export, panel cleaning, or service cost (INR/USD).`;
    }

    this.sessions.set(input.sessionId, state);
    return { response, sessionId: input.sessionId };
  }
}
