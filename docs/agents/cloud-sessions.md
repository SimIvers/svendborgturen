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

Safari's engine isn't installed. Playwright's own image has it, and Chromium too, so this runs any browser test:

```bash
export TEST_DATABASE=$(node -e "import('./supabase/local/connection.ts').then((m) => console.log(JSON.stringify(m.localConnection())))")
version=$(npx playwright --version | cut -d ' ' -f 2)
docker run --rm --network host --ipc host -e TEST_DATABASE -v "$PWD:$PWD" -w "$PWD" \
  "mcr.microsoft.com/playwright:v$version-noble" npx playwright test --project iphone --project "whole story"
```

After that, the other commands in `docs/testing.md` work as written.

The `older iphone` project starts a container itself, so run it outside that image: `npx playwright test --project "older iphone"`.
