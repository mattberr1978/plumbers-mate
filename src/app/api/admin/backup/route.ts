import { backupDownload } from '@/server/backup';

export const dynamic = 'force-dynamic';

/** The newest encrypted backup (`npm run backup:pull`). Needs the admin password – see backupDownload. */
export async function GET(req: Request) {
  return backupDownload(req);
}
