#!/usr/bin/env bash
# Makes the backups. Everything it writes is encrypted with the owner's public key, so only the owner can open it.
#   backup/backup.sh data <folder>              everything that members have saved
#   backup/backup.sh closed-accounts <folder>   the short list of what must be closed again after a restore
#   backup/backup.sh finished <job>             tells the database, once the files have been stored
# The private repository runs it, see docs/backups.md. NEVER run it in a public one, not even with encryption.
set -euo pipefail
umask 077
source "$(dirname "$0")/common.sh"

encrypt() {
  age --encrypt --recipient "$BACKUP_PUBLIC_KEY" --output "$1"
}

task=${1:-}
case $task in
  data | closed-accounts)
    folder=${2:?Say which folder to write in}
    [[ ${BACKUP_PUBLIC_KEY:-} =~ ^age1[a-z0-9]{58}$ ]] ||
      stop "BACKUP_PUBLIC_KEY must be the public key, which starts with age1. Never use the secret key here."
    ;;
  finished) ;;
  *) stop "Say what to do: data, closed-accounts or finished." ;;
esac
use_database

case $task in
  data)
    version=$(ask 'select max(version) from supabase_migrations.schema_migrations')
    # A new table is included by itself. What is left out:
    # - sign-ins and phones: everyone signs in again after a restore, and that connects the phone again
    # - warnings about unused accounts: someone may have used the app since, so they get a new warning
    # - what belongs to one database and not to the members: sender, jobs, last_wake
    {
      echo "-- Schema version: $version"
      postgres pg_dump --data-only --no-owner --no-privileges \
        --table 'public.*' --table auth.users --table auth.identities \
        --exclude-table public.phones --exclude-table public.deliveries \
        --exclude-table public.unused_account_warnings \
        --exclude-table public.sender --exclude-table public.jobs --exclude-table public.last_wake
    } | gzip | encrypt "$folder/data.sql.gz.age"

    # In a file of its own, apart from the list of scrambled emails that it belongs to.
    key=$(ask "select decrypted_secret from vault.decrypted_secrets where name = 'removed_emails_key'")
    [[ $key =~ ^[0-9a-f]{64}$ ]] || stop "The key for the emails of removed members is missing or looks wrong."
    printf '%s' "$key" | encrypt "$folder/removed-emails-key.age"
    ;;

  closed-accounts)
    ask "copy (
      select 'closed', id::text, closed_at from public.closed_accounts
      union all select 'removed', scrambled_email, null from public.removed_emails
    ) to stdout" | encrypt "$folder/closed-accounts.age"
    ;;

  finished)
    # The job adds itself the first time, so that only a version that has backups gives a warning when one is late.
    # GitHub starts the nightly job up to 8 hours late, and the hourly one only every 4 to 11 hours (December 2026).
    case ${2:-} in
      backup) late_after='36 hours' ;;
      closed_accounts) late_after='26 hours' ;;
      *) stop "Say which job: backup or closed_accounts." ;;
    esac
    ask "insert into public.jobs (name, late_after) values ('$2', '$late_after')
      on conflict (name) do update set late_after = excluded.late_after, finished_at = public.app_now()"
    ;;
esac
