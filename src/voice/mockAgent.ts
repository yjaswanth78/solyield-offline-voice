import type { AgentAdapter } from './types';

export class MockSolarAgent implements AgentAdapter {
  async sendMessage(input: {
    sessionId: string;
    message: string;
  }): Promise<{ response: string; sessionId: string }> {
    const msg = input.message.toLowerCase();

    let response =
      'Logged your observation for site PV-1024. Please confirm if you want to check inverter status or battery SOC.';

    if (msg.includes('generation') || msg.includes('yesterday') || msg.includes('kwh')) {
      response =
        'Site PV-1024 generated 125.4 kWh yesterday, compared to the expected 140 kWh. MPPT 2 string 1 is at 620 VDC.';
    } else if (msg.includes('alarm') || msg.includes('039') || msg.includes('fault')) {
      response =
        'Alarm 039 is active on inverter 2. **Do not restart** until DC isolation is verified.';
    } else if (msg.includes('battery') || msg.includes('soc') || msg.includes('bess')) {
      response =
        'BESS-07 state of charge is 85%, currently discharging at -2.5 kW.';
    } else if (msg.includes('cost') || msg.includes('bill') || msg.includes('inr')) {
      response =
        'Estimated service visit cost is INR 12,500 scheduled for 09:15 AM IST.';
    }

    return { response, sessionId: input.sessionId };
  }
}