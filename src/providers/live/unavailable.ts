import type { AddressFinder, Emailer } from '../types';

/**
 * Not set up on the live copy yet, and never faked there:
 * - Email. Screens hide "Email it" (`available: false`); Share still opens the engineer's own mail app.
 * - Address finder (needs a paid Royal Mail licence). server/features.ts keeps it off, so the plain address boxes show.
 */
export const noEmail: Emailer = {
  available: false,
  async send() { throw new Error('Email isn’t set up on the live copy'); },
};
export const noAddressFinder: AddressFinder = {
  available: false,
  async find() { throw new Error('The address finder isn’t set up on the live copy'); },
};
