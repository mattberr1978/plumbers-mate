import { describe, it, expect } from 'vitest';
import { contrastRatio, NOTEBOOK, pipeColour, siteVars } from '@/components/site/notebook';

// W3: the "engineer's notebook" website. Pipe yellow carries navy text, so any engineer colour must keep AA with navy.
describe('notebook website colours', () => {
  it('uses gas-pipe yellow when the engineer has no colour', () => {
    expect(pipeColour(undefined)).toBe('#e0a526');
    expect(pipeColour('')).toBe('#e0a526');
  });

  it('keeps an engineer colour that navy text can sit on (AA)', () => {
    expect(pipeColour('#f2b544')).toBe('#f2b544');
    expect(pipeColour('#7FD1AE')).toBe('#7fd1ae');
  });

  it('falls back to yellow when navy on the colour would be hard to read, or it isn’t a colour', () => {
    expect(pipeColour('#c2410c')).toBe('#e0a526');
    expect(pipeColour('#1f2d36')).toBe('#e0a526');
    expect(pipeColour('red')).toBe('#e0a526');
    expect(pipeColour('#e0a526; background:url(x)')).toBe('#e0a526');
  });

  it('the fixed palette passes AA where text sits on it', () => {
    expect(contrastRatio(NOTEBOOK.navy, NOTEBOOK.pipe)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(NOTEBOOK.pipeInk, NOTEBOOK.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(NOTEBOOK.dim, NOTEBOOK.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(NOTEBOOK.safe, '#fffdf6')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#ffffff', NOTEBOOK.gasRed)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(NOTEBOOK.onNavy, NOTEBOOK.navy)).toBeGreaterThanOrEqual(4.5);
  });

  it('sets the pipe colour as a CSS variable for the whole site', () => {
    expect(siteVars({ primaryColor: '#f2b544' })).toEqual({ '--color-pipe': '#f2b544' });
    expect(siteVars({})).toEqual({ '--color-pipe': '#e0a526' });
  });
});
