#!/bin/sh
# Render start: make sure the persistent disk holds a complete demo database, then start the app.
# Creating a database from scratch needs more memory than the server has, so a ready-made one is
# built during the build (.demo-template) and copied here. Anything without the .demo-ready marker
# (e.g. a half-made database from an earlier failed boot) is replaced, and so is a database built
# from older sample data (the marker holds a version of the sample data, so a deploy that changes it
# gives a fresh demo; other deploys keep whatever was done in the demo).
set -e
DATA="${DATA_DIR:-/var/data}"
if ! cmp -s "$DATA/.demo-ready" .demo-template/.demo-ready; then
  echo "Installing demo data into $DATA"
  mkdir -p "$DATA"
  rm -rf "$DATA/pg" "$DATA/files"
  cp -R .demo-template/. "$DATA/"
else
  echo "Using existing demo data in $DATA"
fi
exec node --max-old-space-size=256 node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
