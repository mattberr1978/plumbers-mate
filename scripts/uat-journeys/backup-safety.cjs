// S3/S6: the admin-only addresses for backups and health. The demo has no backup passphrase, so nothing may be sent.
module.exports = async ({ BASE, sim, g, check }) => {
  const get = async (page, path) => { const r = await page.request.get(`${BASE}${path}`); return { status: r.status(), body: await r.text(), cache: r.headers()['cache-control'] }; };

  const backup = await get(sim, '/api/admin/backup');
  const backupNoPassword = await get(g, '/api/admin/backup');
  check('BK1', 'Backup download: needs the admin password, and refuses to send anything when no backup passphrase is set',
    backupNoPassword.status === 401 && backup.status === 503 && /BACKUP_PASSPHRASE/.test(backup.body) && backup.cache === 'no-store', JSON.stringify({ backup, backupNoPassword }).slice(0, 300));

  const health = await get(g, '/api/health');
  const detail = await get(sim, '/api/health/detail');
  const detailNoPassword = await get(g, '/api/health/detail');
  check('BK2', 'Health: the public address only says OK; disk, backup and timer details need the admin password',
    health.status === 200 && health.body === '{"ok":true}' && detailNoPassword.status === 401 && detail.status === 200 && JSON.parse(detail.body).database === 'ok', JSON.stringify({ health, detail, detailNoPassword }).slice(0, 300));
};
