// What the app uses that iPhones with iOS 15 don't have. Loaded before everything else, see main.tsx.

// Came with iOS 16. Without it, booking, choosing a password and searching for an address would crash.
AbortSignal.timeout ??= (milliseconds) => {
  const controller = new AbortController()
  setTimeout(() => controller.abort(new DOMException('It took too long.', 'TimeoutError')), milliseconds)
  return controller.signal
}
