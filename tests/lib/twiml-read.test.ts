import { describe, it, expect } from 'vitest';
import { readTwiml } from '@/lib/twiml-read';
import { response, say } from '@/server/voice';

describe('readTwiml', () => {
  it('reads the menu: say inside gather, then redirect', () => {
    const xml = response(`<Gather numDigits="1" timeout="6" action="/api/voice/menu?attempt=1" method="POST">${say('Press 1 & 2')}</Gather>`, `<Redirect method="POST">/api/voice/menu?attempt=1</Redirect>`);
    expect(readTwiml(xml)).toEqual([
      { type: 'say', text: 'Press 1 & 2' },
      { type: 'gather', action: '/api/voice/menu?attempt=1', numDigits: 1 },
      { type: 'redirect', url: '/api/voice/menu?attempt=1' },
    ]);
  });

  it('reads a screened dial', () => {
    const xml = response(`<Dial timeout="20" action="/api/voice/after-dial" method="POST"><Number url="/api/voice/screen">+447700900200</Number></Dial>`);
    expect(readTwiml(xml)).toEqual([{ type: 'dial', number: '+447700900200', action: '/api/voice/after-dial', screenUrl: '/api/voice/screen' }]);
  });

  it('reads record and hangup', () => {
    const xml = response(say('Leave a message'), `<Record maxLength="120" action="/api/voice/recording?job=install" method="POST"/>`, '<Hangup/>');
    expect(readTwiml(xml)).toEqual([
      { type: 'say', text: 'Leave a message' },
      { type: 'record', action: '/api/voice/recording?job=install' },
      { type: 'hangup' },
    ]);
  });

  it('reads an empty response as no steps', () => {
    expect(readTwiml(response())).toEqual([]);
  });
});
