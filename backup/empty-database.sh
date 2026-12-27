#!/usr/bin/env bash
# Starts an empty database on this computer, like a new project at Supabase, to practise a restore in:
#   backup/empty-database.sh start|stop <folder>
# It runs beside the usual local database, with its own name and ports, and keeps its settings in the folder.
set -euo pipefail

task=${1:?Say start or stop}
folder=${2:?Say which folder to keep its settings in}
code=$(cd "$(dirname "$0")/.." && pwd)

case $task in
  start)
    mkdir -p "$folder/supabase/migrations"
    cp -r "$code/supabase/templates" "$folder/supabase/"
    # No migrations, and no test clock.
    sed -e 's/"project_id": "svendborgturen"/"project_id": "svendborgturen-restore"/' \
      -e 's/"db": {/"api": { "port": 55321 },\n  "db": {\n    "port": 55322, "shadow_port": 55320,/' \
      -e 's/"seed": { "enabled": true/"seed": { "enabled": false/' \
      "$code/supabase/config.jsonc" >"$folder/supabase/config.jsonc"
    cd "$code"
    # What it prints has keys in it, but only for this database.
    npx supabase start --workdir "$folder" --exclude mailpit >/dev/null
    ;;
  stop)
    cd "$code"
    npx supabase stop --no-backup --workdir "$folder" >/dev/null
    ;;
  *) echo "Say start or stop"; exit 1 ;;
esac
