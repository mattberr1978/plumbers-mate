import { getDb } from '@/db/client';
import { vCard } from '@/domain/phone-apps';
import { billingAddress, getCustomer } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'phoneApps')) return new Response('Not found', { status: 404 });
  const c = await getCustomer(await getDb(), eng.id, id);
  if (!c) return new Response('Not found', { status: 404 });
  const body = vCard({ name: c.name, phone: c.phone, email: c.email, address: billingAddress(c) || null });
  return new Response(body, { headers: { 'Content-Type': 'text/vcard; charset=utf-8', 'Content-Disposition': `attachment; filename="${c.name.replace(/[^\w -]/g, '').trim() || 'customer'}.vcf"` } });
}
