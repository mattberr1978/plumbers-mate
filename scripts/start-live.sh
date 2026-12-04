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
exec node --max-old-space-size=256 node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
