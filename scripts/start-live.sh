#!/bin/sh
# Render start for the LIVE copy (real engineers). Unlike start-demo.sh this NEVER replaces or resets
# an existing database: real customers' enquiries, certificates and invoices live on this disk.
# Only on the very first boot (no database yet) is the empty database built during the build
# (.live-template) copied on. New migrations are applied by the app as it starts.
set -e
DATA="${DATA_DIR:-/var/data}"
TEMPLATE="${LIVE_TEMPLATE:-.live-template}"

if [ -f "$DATA/.demo-ready" ]; then
  echo "This disk holds the DEMO database – refusing to start the live copy on it." >&2
  exit 1
fi

# Restoring a backup: Matt copies one to $DATA/restore-this.pmbackup and restarts the service. It happens here because
# the app isn't running yet, so the swap is safe and there's memory for it. What was there is moved aside, never
# deleted. If the backup can't be opened, the app starts with the data it had. Only a finished restore has the marker.
ASKED="$DATA/restore-this.pmbackup"
READY="$DATA/restore-ready"
rm -rf "$READY".unpacking-*
if [ -f "$ASKED" ] && [ ! -e "$READY" ]; then
  echo "Restoring the backup in $ASKED"
  if ! npm run -s backup:restore -- --file "$ASKED" --into "$READY" </dev/null; then
    echo "That backup could not be restored. Starting with the data as it was." >&2
    mv "$ASKED" "$DATA/restore-failed.pmbackup"
  fi
fi
if [ -f "$READY/.restore-complete" ] && [ -f "$READY/pg/PG_VERSION" ]; then
  rm -f "$ASKED"
  ASIDE="$DATA/before-restore-$(date +%Y%m%d%H%M%S)"
  echo "Putting the restored backup in place; the old data is kept in $ASIDE"
  mkdir -p "$ASIDE"
  for part in files feedback pg; do
    # One at a time, database last: if the server stops half way, the next start carries on from here.
    [ -e "$READY/$part" ] || continue
    if [ -e "$DATA/$part" ]; then mv "$DATA/$part" "$ASIDE/$part"; fi
    mv "$READY/$part" "$DATA/$part"
  done
  rm -rf "$READY"
fi

if [ -f "$DATA/pg/PG_VERSION" ]; then
  echo "Using the existing live database in $DATA"
else
  if [ ! -f "$TEMPLATE/pg/PG_VERSION" ]; then
    echo "No empty database in $TEMPLATE – the build must run npm run build:live-data" >&2
    exit 1
  fi
  mkdir -p "$DATA"
  if [ -e "$DATA/pg" ]; then
    # A half-made database (e.g. an earlier failed boot). Keep it to one side rather than deleting anything.
    KEEP="$DATA/pg-unfinished-$(date +%Y%m%d%H%M%S)"
    echo "Moving an unfinished database aside to $KEEP"
    mv "$DATA/pg" "$KEEP"
  fi
  echo "First start: installing an empty live database into $DATA"
  rm -rf "$DATA/pg.new"
  cp -R "$TEMPLATE/pg" "$DATA/pg.new"
  mv "$DATA/pg.new" "$DATA/pg"
fi

if [ -n "$LIVE_START_CHECK_ONLY" ]; then exit 0; fi  # tests stop here
# Give big short-lived memory (locking the daily backup) straight back to the server. Without this the app grew by
# about 100MB after a few backups; with it, about 20MB. Measured in a 512MB box, December 2026.
export MALLOC_MMAP_THRESHOLD_=131072
exec node --max-old-space-size=256 node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
