#!/bin/sh
# Render start: on first boot copy the pre-built demo database onto the persistent disk, then start the app.
set -e
DATA="${DATA_DIR:-/var/data}"
if [ ! -d "$DATA/pg" ]; then
  echo "First boot: copying demo data to $DATA"
  mkdir -p "$DATA"
  cp -R .demo-template/. "$DATA/"
fi
exec node --max-old-space-size=256 node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
