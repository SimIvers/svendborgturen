# Backups are encrypted and kept in a private GitHub repository

Supabase's free plan has no backups that we can rely on, and its paid plan costs more than the budget. So we copy the live database every night ourselves. The copies are encrypted with a public key and kept for 30 days as files of a separate, private GitHub repository. Only the owner has the secret key that opens them, and lends it to GitHub for the few minutes that a restore takes.

We considered storage at Cloudflare. It would also be free at our size, but it needs a subscription and a key more, and the job that makes the copy still has to run somewhere. A private repository does both, needs no new account, and deletes the files by itself.

## Consequences

The code and the backups depend on the same GitHub account. Someone who takes it over can't read the backups, but can delete them. The database itself is still at Supabase then. If the owner loses the secret key, the existing backups are useless. GitHub may start the jobs late, so a backup can be a little more than a day old.
