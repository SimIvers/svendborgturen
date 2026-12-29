import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { securityHeaders } from './scripts/security-headers.ts'
import { offlinePage } from './src/offlinePage.ts'
import { localConnection } from './supabase/local/connection.ts'

export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, process.cwd())
  const isSet = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLIC_KEY

  if (!isSet && command === 'build') {
    throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLIC_KEY to the database this build should use.')
  }
  // `npm run dev` uses the database on this computer unless told otherwise.
  if (!isSet && !isPreview) {
    const { url, publicKey } = localConnection()
    process.env.VITE_SUPABASE_URL = url
    process.env.VITE_SUPABASE_PUBLIC_KEY = publicKey
  }
  return {
    plugins: [
      react(),
      securityHeaders(env),
      {
        name: 'offline-page',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'offline.html', source: offlinePage() })
        },
      },
      {
        // For open apps (src/useNewRelease.ts), and for checking what is live (scripts/live-release.sh).
        name: 'release-name',
        generateBundle() {
          if (env.VITE_RELEASE) this.emitFile({ type: 'asset', fileName: 'release.txt', source: env.VITE_RELEASE })
        },
      },
    ],
    // Publishes the readable code next to the app, so that error reports can point to it. The code is public anyway.
    // The oldest browsers the app is made for. This rewrites newer ways of writing code, but it can't add what a
    // browser lacks (src/olderPhones.ts) or rewrite a search pattern. So a test opens the app in an old one.
    build: { sourcemap: true, target: ['safari15.4', 'chrome111'] },
  }
})
