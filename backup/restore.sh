#!/usr/bin/env bash
# Puts a backup into a new, empty database, and closes the accounts again that were closed after it was made:
#   backup/restore.sh <folder with the three files from backup.sh>
# The steps around it are in docs/backups.md. It never changes a database that is in use. If it stops halfway, no
# member's details have been saved, but the project is no longer empty, so begin again with a new one. NEVER run it in a public repository: the log could show members' details.
set -euo pipefail
umask 077
source "$(dirname "$0")/common.sh"

files=${1:?Say which folder the backup is in}
code=$(cd "$(dirname "$0")/.." && pwd)
[[ ${BACKUP_SECRET_KEY:-} == AGE-SECRET-KEY-1* ]] ||
  stop "BACKUP_SECRET_KEY must be the secret key, which starts with AGE-SECRET-KEY-1."
# If the accounts were deleted by mistake, that mistake is on the list too. This leaves out what came after a time.
closed_before=${CLOSED_BEFORE:-infinity}
[[ $closed_before == infinity || $closed_before =~ ^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(Z|[+-][0-9]{2}:[0-9]{2})$ ]] ||
  stop "CLOSED_BEFORE must look like 2027-01-15T14:30+01:00."
use_database

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
open_file() {
  printf '%s\n' "$BACKUP_SECRET_KEY" | age --decrypt --identity - "$files/$1" || stop "$1 can't be opened. Is the key the right one?"
}

echo "Opening the backup"
open_file data.sql.gz.age | gunzip >"$work/data.sql"
open_file closed-accounts.age >"$work/closed-accounts"
removed_emails_key=$(open_file removed-emails-key.age)
[[ $removed_emails_key =~ ^[0-9a-f]{64}$ ]] || stop "The key for the emails of removed members looks wrong."
version=$(sed -n '1s/^-- Schema version: \([0-9]\{14\}\)$/\1/p' "$work/data.sql")
compgen -G "$code/supabase/migrations/${version:-none}_*.sql" >/dev/null ||
  stop "This code is older than the backup. Use the newest code."

echo "Checking that the database is new and empty"
[ "$(ask "select exists (select from auth.users) or to_regclass('public.members') is not null")" = f ] ||
  stop "The database is not new and empty, so nothing was changed. Restore into a new project."

# As it was when the backup was made. The next release brings the rest of the changes.
echo "Preparing the database"
mkdir "$work/code"
cp -r "$code/supabase" "$work/code/"
for migration in "$work"/code/supabase/migrations/*.sql; do
  name=$(basename "$migration")
  if [[ ${name%%_*} > $version ]]; then rm "$migration"; fi
done
(cd "$code" && npx supabase db push --remote="$database" --workdir "$work/code" --yes)

echo "Restoring"
# Everything goes into one file first, so that the database can't get half of it.
{
  # Without this, every trip would be announced to everyone again.
  echo "set session_replication_role = replica;"
  cat "$work/data.sql"
  echo "reset all;"

  echo "do \$\$ begin
    perform vault.update_secret(id, '$removed_emails_key') from vault.secrets where name = 'removed_emails_key';
    if not found then raise exception 'removed_emails_key_missing'; end if;
  end \$\$;"

  echo "create temporary table closed_since (kind text, value text, closed_at timestamptz) on commit drop;"
  echo "copy closed_since from stdin;"
  cat "$work/closed-accounts"
  echo "\\."
  cat "$(dirname "$0")/apply-again.sql"
} >"$work/restore.sql"
postgres psql --no-psqlrc --quiet --tuples-only --no-align --single-transaction --output /dev/null \
  --set ON_ERROR_STOP=1 --set VERBOSITY=terse --set "closed_before=$closed_before" <"$work/restore.sql"

echo "The restored database has:"
ask "select format('%s accounts, %s members, %s trips and %s bookings',
  (select count(*) from auth.users), (select count(*) from public.members),
  (select count(*) from public.trips), (select count(*) from public.bookings))"
ask "select format('%s closed accounts are noted. The newest was closed at %s UTC', count(*),
  max(closed_at) at time zone 'UTC') from public.closed_accounts"
if [ "$closed_before" != infinity ]; then
  echo "Everything on the list from $closed_before and later was left out."
fi
