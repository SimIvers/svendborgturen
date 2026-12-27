# Shared by release.sh here and the scripts in backup/.
# Sets $project (its name at Supabase) and $database (the whole address, with the password in it) from the two secrets
# DATABASE_ADDRESS and DATABASE_PASSWORD. The first is copied from Supabase with a placeholder in brackets for the password.
use_database_secrets() {
  if [[ ! ${DATABASE_ADDRESS:-} =~ ^postgres(ql)?://postgres\.([a-z0-9]+):\[[^]]*\]@[^/]+/postgres$ ]]; then
    echo "::error::DATABASE_ADDRESS is not the Session pooler address with the password left out. See docs/releases.md." >&2
    return 1
  fi
  project=${BASH_REMATCH[2]}
  if [ -z "${DATABASE_PASSWORD:-}" ]; then
    echo "::error::DATABASE_PASSWORD is missing. See docs/releases.md." >&2
    return 1
  fi
  local password
  password=$(DATABASE_PASSWORD=$DATABASE_PASSWORD jq -rn '$ENV.DATABASE_PASSWORD | @uri')
  # GitHub hides the password itself in the log, but not this spelling of it. In this command, % is written %25.
  echo "::add-mask::${password//%/%25}"
  database="${DATABASE_ADDRESS/\[*\]/$password}?sslmode=require"
}
