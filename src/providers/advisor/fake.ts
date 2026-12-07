import type { Cause } from '@/domain/kt';
import type { Advisor, AdvisorInput } from './types';

/**
 * Rules-based advisor: a canned KT flow for the common boiler faults (no heat / lockout, low pressure,
 * no hot water, no heating, frozen condensate, intermittent lockouts). Each cause says which IS / IS NOT
 * answers it fits; src/domain/kt.ts does the ranking. What to check only – never how to dismantle.
 */
const MANUAL = 'See the service procedure section in your manuals app.';

export const COMMON_CAUSES: Cause[] = [
  {
    id: 'condensate', label: 'Blocked or frozen condensate', cost: 1,
    why: 'A blocked trap or frozen outside pipe backs up and locks the boiler out, often with gurgling.',
    test: 'Check the condensate trap and the outside pipe for a blockage or ice.',
    expects: { service: ['both'], lockout: ['yes'], ignition: ['lights_then_out', 'no_light'], pressure: ['no'], noise: ['gurgle', 'none'], radiators: ['none'] },
    changes: ['frost'], found: 'the condensate pipe was blocked', parts: ['Condensate trap'],
  },
  {
    id: 'pressure_leak', label: 'Low pressure – a leak on the system', cost: 1,
    why: 'Pressure falling away means water is leaving the system; the boiler stops on low pressure.',
    test: 'Check the gauge, then look for leaks: the pressure relief pipe outside, radiator valves, under the boiler.',
    expects: { service: ['both'], lockout: ['yes'], ignition: ['no_try'], pressure: ['fast', 'slow'], radiators: ['none'] },
    changes: ['top_up', 'other_work'], found: 'there was a leak losing pressure', parts: ['Pressure relief valve'],
  },
  {
    id: 'expansion', label: 'Expansion vessel flat', cost: 1,
    why: 'A flat vessel makes the pressure rise when hot and drop when cold, so it creeps down over days.',
    test: 'Check the vessel charge with the system drained down to zero – see the service instructions for the right figure.',
    expects: { service: ['both'], lockout: ['yes'], pressure: ['slow'], timing: ['sometimes'] },
    changes: ['top_up'], found: 'the expansion vessel had lost its charge',
  },
  {
    id: 'gas_supply', label: 'Gas supply – low inlet working pressure', cost: 1,
    why: 'Not enough gas at the appliance gives ignition lockouts even when the parts are fine.',
    test: 'Check inlet working pressure at the gas valve test point before suspecting the gas valve.',
    expects: { service: ['both'], lockout: ['yes'], ignition: ['no_light', 'lights_then_out'], pressure: ['no'], radiators: ['none'] },
    changes: ['other_work'], found: 'the gas supply pressure was low',
  },
  {
    id: 'electrode', label: 'Ignition or flame sensing electrode', cost: 2,
    why: 'A worn, dirty or badly gapped electrode won’t light or won’t prove the flame – often only now and then.',
    test: `Check the electrode condition, gap and lead. ${MANUAL}`,
    expects: { service: ['both'], lockout: ['yes'], ignition: ['no_light', 'lights_then_out'], pressure: ['no'], timing: ['sometimes', 'every'], radiators: ['none'] },
    found: 'the ignition electrode had worn', parts: ['Ignition electrode'],
  },
  {
    id: 'fan_flue', label: 'Fan or flue (air pressure)', cost: 2,
    why: 'If the fan doesn’t run up or the flue is blocked, the boiler never gets to ignition.',
    test: 'Check the flue terminal is clear and the fan runs up to speed.',
    expects: { service: ['both'], lockout: ['yes'], ignition: ['no_try', 'no_light'], pressure: ['no'], noise: ['none'], radiators: ['none'] },
    changes: ['frost', 'other_work'], found: 'the fan wasn’t running properly', parts: ['Fan'],
  },
  {
    id: 'gas_valve', label: 'Gas valve', cost: 3,
    why: 'A failed valve stops gas reaching the burner every time – but only once supply and ignition are proved good.',
    test: `Only once the inlet pressure and ignition are proved good: check the valve. ${MANUAL}`,
    expects: { service: ['both'], lockout: ['yes'], ignition: ['no_light'], pressure: ['no'], timing: ['every'], radiators: ['none'] },
    found: 'the gas valve had failed', parts: ['Gas valve'],
  },
  {
    id: 'diverter', label: 'Diverter valve', cost: 2,
    why: 'A sticking diverter sends all the heat one way: heating but no hot water, or the other way round.',
    test: 'With hot water off and the heating calling, feel whether the heating flow warms – then check the diverter actuator moves.',
    expects: { service: ['ch_only', 'hw_only'], lockout: ['no'], ignition: ['lights_ok'], pressure: ['no'], radiators: ['none', 'all'] },
    found: 'the diverter valve was sticking', parts: ['Diverter valve cartridge'],
  },
  {
    id: 'pump', label: 'Pump stuck or failed', cost: 2,
    why: 'No circulation: the boiler fires, overheats and cuts out or kettles, and the radiators stay cold.',
    test: 'Check the pump is running (listen, feel) and the flow pipe warms past the pump.',
    expects: { service: ['both', 'ch_only'], ignition: ['lights_then_out', 'lights_ok'], pressure: ['no'], noise: ['kettle', 'none'], radiators: ['none'] },
    changes: ['power_cut'], found: 'the pump had stuck', parts: ['Pump'],
  },
  {
    id: 'controls', label: 'Controls or zone valve – not calling for heat', cost: 1,
    why: 'If the thermostat, programmer or a zone valve isn’t calling, the boiler never fires for heating.',
    test: 'Check the thermostat and programmer are calling, and the zone valve head opens and makes its switch.',
    expects: { service: ['ch_only'], lockout: ['no'], ignition: ['no_try'], pressure: ['no'], radiators: ['none'] },
    changes: ['new_controls', 'power_cut'], found: 'the heating controls weren’t calling for heat', parts: ['Zone valve head'],
  },
  {
    id: 'air_sludge', label: 'Air or sludge in the radiators', cost: 1,
    why: 'Some radiators warm and others cold, or cold at the top or bottom, points at air or sludge, not the boiler.',
    test: 'Check which radiators are cold and where – top (air) or bottom (sludge) – and the balancing.',
    expects: { service: ['ch_only'], lockout: ['no'], ignition: ['lights_ok'], pressure: ['no'], radiators: ['some', 'all'] },
    changes: ['top_up', 'other_work'], found: 'there was air and sludge in the radiators',
  },
];

export function fakeAdvisor(causes: Cause[] = COMMON_CAUSES): Advisor {
  return {
    name: 'rules',
    async causes(input: AdvisorInput) {
      void input;
      return structuredClone(causes);
    },
  };
}
