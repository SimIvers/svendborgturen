# Shared by backup.sh and restore.sh.
source "$(dirname "${BASH_SOURCE[0]}")/../scripts/database-address.sh"

# Not to the normal output, which may be on its way into a file.
stop() {
  echo "::error::$1 See docs/backups.md." >&2
  exit 1
}

# Postgres's own tools, in the same main version as Supabase's database. They must not be older than it.
postgres_tools=postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325

# Runs one of them on the database in $database. The address holds the password, so it is not in the command itself.
postgres() {
  local tool=$1
  shift
  DATABASE=$database docker run --rm --interactive --network host --env DATABASE "$postgres_tools" \
    sh -c 'tool=$1; shift; exec "$tool" --dbname="$DATABASE" "$@"' sh "$tool" "$@"
}

# Asks one question, and stops if the database refuses it.
ask() {
  postgres psql --no-psqlrc --quiet --tuples-only --no-align --set ON_ERROR_STOP=1 --command "$1"
}

# Sets $database from the same two secrets as releases use. On your own computer, DATABASE_URL can be used instead.
use_database() {
  if [ -n "${DATABASE_URL:-}" ]; then database=$DATABASE_URL; else use_database_secrets; fi
}
