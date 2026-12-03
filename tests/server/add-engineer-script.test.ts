import { describe, it, expect } from 'vitest';
import { inputFromArgs } from '../../scripts/add-engineer';

describe('npm run add-engineer flags', () => {
  it('reads the details given as flags and leaves the rest to be asked', () => {
    expect(inputFromArgs(['--url', 'https://live.example', '--business-name', 'Dave Heating', '--mobile', '07700900321', '--hours', 'Mon-Fri 08:00-17:00'])).toEqual({
      url: 'https://live.example',
      input: { businessName: 'Dave Heating', mobile: '07700900321', hours: 'Mon-Fri 08:00-17:00' },
    });
  });

  it('turns down a flag it does not know, so typos are caught', () => {
    expect(() => inputFromArgs(['--mobil', '07700900321'])).toThrow();
  });
});
