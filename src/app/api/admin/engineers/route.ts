import { getDb } from '@/db/client';
import { addEngineerRequest } from '@/server/engineers';

export const dynamic = 'force-dynamic';

/** Add a real engineer (`npm run add-engineer`). Needs the admin password – see addEngineerRequest. */
export async function POST(req: Request) {
  return addEngineerRequest(await getDb(), req);
}
