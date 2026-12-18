import { z } from 'zod';
import { formatAddress } from './customer';

/** Everything printed on every certificate and invoice. Bank details are for invoices only and are never logged. */
export const BusinessDetailsSchema = z.object({
  tradingName: z.string().trim().min(1, 'Add your trading name').max(100),
  companyName: z.string().trim().max(100).default(''),
  companyNumber: z.string().trim().max(20).default(''),
  /** The printed address, built from the boxes below (older saves only have this). */
  address: z.string().trim().min(1, 'Add your business address').max(300),
  addressLine1: z.string().trim().max(100).default(''),
  addressLine2: z.string().trim().max(100).default(''),
  addressTown: z.string().trim().max(60).default(''),
  addressPostcode: z.string().trim().max(10).default(''),
  gasSafeNumber: z.string().trim().regex(/^\d{5,8}$/, 'Gas Safe registration number is 5 to 8 digits'),
  engineerName: z.string().trim().min(1, 'Add your name').max(100),
  licenceNumber: z.string().trim().max(30).default(''),
  phone: z.string().trim().min(1, 'Add your phone number').max(30),
  email: z.string().trim().max(120).refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'That email doesn’t look right').default(''),
  bankName: z.string().trim().max(60).default(''),
  /** The name on the bank account, printed on invoices. Blank = the company or trading name. */
  accountName: z.string().trim().max(100).default(''),
  sortCode: z.string().trim().refine((v) => v === '' || /^\d{2}-?\d{2}-?\d{2}$/.test(v), 'Sort code is six digits, like 00-00-00').default(''),
  accountNumber: z.string().trim().refine((v) => v === '' || /^\d{8}$/.test(v), 'Account number is eight digits').default(''),
  /** Assumed: 14 days. */
  paymentTermsDays: z.coerce.number().int().min(0, 'Between 0 and 120 days').max(120, 'Between 0 and 120 days').default(14),
  /** Assumed: off – no VAT is shown. */
  vatRegistered: z.coerce.boolean().default(false),
  vatNumber: z.string().trim().max(20).default(''),
  /** Logo for the top right of documents: PNG or JPG (max 1 MB) kept as base64 text. Empty = no logo. */
  logo: z.string().max(1_400_000).default(''),
  /** X1: where "Send to my accountant" emails go. Blank = Gary picks when the email opens. */
  accountantEmail: z.string().trim().max(120).refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'That email doesn’t look right').default(''),
});
export type BusinessDetails = z.infer<typeof BusinessDetailsSchema>;

/** An obviously fake account for the demo (never a real one). */
export function demoBusinessDetails(): BusinessDetails {
  return {
    tradingName: 'Gary Gas',
    companyName: 'Gary Gas Heating Ltd',
    companyNumber: '00000000',
    address: '1 Demo Street, Lee, London, SE12 0AA',
    addressLine1: '1 Demo Street',
    addressLine2: 'Lee',
    addressTown: 'London',
    addressPostcode: 'SE12 0AA',
    gasSafeNumber: '000000',
    engineerName: 'Gary Gas',
    licenceNumber: '0000000',
    phone: '020 7946 0000',
    email: 'gary@example.com',
    bankName: 'Demo Bank (not real)',
    accountName: 'Gary Gas Heating Ltd',
    sortCode: '00-00-00',
    accountNumber: '00000000',
    paymentTermsDays: 14,
    vatRegistered: false,
    vatNumber: '',
    logo: '',
    accountantEmail: '',
  };
}

export const DEFAULT_BUSINESS: BusinessDetails = {
  tradingName: '', companyName: '', companyNumber: '', address: '', addressLine1: '', addressLine2: '', addressTown: '', addressPostcode: '', gasSafeNumber: '', engineerName: '', licenceNumber: '', phone: '', email: '',
  bankName: '', accountName: '', sortCode: '', accountNumber: '', paymentTermsDays: 14, vatRegistered: false, vatNumber: '', logo: '', accountantEmail: '',
};

/** When the form sent the address boxes, the printed address is made from them (house number and street first). */
export function withAddressFromBoxes<T extends Record<string, unknown>>(input: T): T & { address?: unknown } {
  if (!('addressLine1' in input)) return input;
  const s = (k: string) => (typeof input[k] === 'string' ? (input[k] as string) : '');
  return { ...input, address: formatAddress({ line1: s('addressLine1'), line2: s('addressLine2'), town: s('addressTown'), postcode: s('addressPostcode').toUpperCase() }) };
}
