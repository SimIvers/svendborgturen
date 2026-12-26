# Running the tests in Claude's cloud sessions

The cloud container needs three things that a normal computer doesn't.

```bash
# Docker is installed but not started.
dockerd >/tmp/dockerd.log 2>&1 &

# The default image registry is blocked by the network settings. Docker Hub has the same images.
export SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io

# Chromium is already installed. Don't run `playwright install`.
export CHROMIUM_PATH=/opt/pw-browsers/chromium
```

After that, the other commands in `README.md` work as written.
