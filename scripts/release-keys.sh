# Used by release.sh. The owner pastes these keys at GitHub by hand, and GitHub never shows them again,
# so a mistake is only seen when a release reads them.

# A copied key often brings a line break or a space with it, which can't be seen when it is pasted.
tidy_keys() {
  local name value
  for name in CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN DATABASE_ADDRESS SUPABASE_PUBLISHABLE_KEY BREVO_API_KEY \
    EMAIL_HOOK_SECRET FIGURES_KEY FEEDBACK_TOKEN SENTRY_DSN VITE_TURNSTILE_SITE_KEY VITE_ADDRESS_SEARCH_CODE; do
    value=${!name:-}
    value=${value#"${value%%[![:space:]]*}"}
    value=${value%"${value##*[![:space:]]}"}
    if [ -n "${!name+set}" ]; then printf -v "$name" '%s' "$value"; fi
  done
}

# The keys that the app works without. One that is missing is fine, but not one that is wrong.
check_optional_keys() {
  # What emails need. See docs/emails.md.
  if [ -n "${BREVO_API_KEY:-}" ] && [[ ! $BREVO_API_KEY =~ ^xkeysib-[A-Za-z0-9-]+$ ]]; then
    echo "::error::BREVO_API_KEY must be an API key from Brevo, which starts with xkeysib-. See docs/emails.md."
    return 1
  fi
  if [ -n "${EMAIL_HOOK_SECRET:-}" ] && [[ ! $EMAIL_HOOK_SECRET =~ ^v1,whsec_[A-Za-z0-9+/]+=*$ ]]; then
    echo "::error::EMAIL_HOOK_SECRET must be the whole secret from Supabase, which starts with v1,whsec_. See docs/emails.md."
    return 1
  fi
  # Opens the totals for the owner's dashboard, so it must be too long to guess.
  if [ -n "${FIGURES_KEY:-}" ] && [[ ! $FIGURES_KEY =~ ^[A-Za-z0-9_-]{32,}$ ]]; then
    echo "::error::FIGURES_KEY must be at least 32 letters and digits. See docs/statistics.md."
    return 1
  fi
  # Lets members' feedback into the list at GitHub. Without it, the app asks them to write an email instead.
  if [ -n "${FEEDBACK_TOKEN:-}" ] && [[ ! $FEEDBACK_TOKEN =~ ^github_pat_[A-Za-z0-9_]+$ ]]; then
    echo "::error::FEEDBACK_TOKEN must be a fine-grained token from GitHub, which starts with github_pat_. See docs/feedback.md."
    return 1
  fi
  # Where error reports go.
  if [ -n "${SENTRY_DSN:-}" ] && [[ ! $SENTRY_DSN =~ ^https://[a-z0-9]+@[a-z0-9.-]+/[0-9]+$ ]]; then
    echo "::error::SENTRY_DSN is not an address from Sentry. Copy it again. See docs/warnings.md."
    return 1
  fi
  # Cloudflare's check that someone is a person. Without the key, the app doesn't ask.
  if [ -n "${VITE_TURNSTILE_SITE_KEY:-}" ] && [[ ! $VITE_TURNSTILE_SITE_KEY =~ ^0x[A-Za-z0-9_-]{10,30}$ ]]; then
    # The secret key has the same start but is usually longer, and the app would show it to everyone.
    echo "::error::TURNSTILE_SITE_KEY must be the site key from Cloudflare, and never the secret key. See docs/sign-in-settings.md."
    return 1
  fi
}
