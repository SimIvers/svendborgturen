// Totals for the owner's dashboard, for whoever has the key. See docs/statistics.md.
import { callDatabase, type Settings } from './database'

const nothing = (status: number) => new Response(null, { status })

/** Answers /api/figures. It is as if the address didn't exist until the owner has made a key. */
export async function giveFigures(request: Request, settings: Settings): Promise<Response> {
  const { FIGURES_KEY, SENDER_KEY: sender_key } = settings
  if (!FIGURES_KEY || !sender_key) return nothing(404)
  if (!(await isSame(request.headers.get('authorization') ?? '', `Bearer ${FIGURES_KEY}`))) return nothing(401)
  try {
    const [figures] = await callDatabase(settings, 'figures', { sender_key })
    return Response.json(figures, { headers: { 'cache-control': 'no-store' } })
  } catch (error) {
    console.error(error)
    return nothing(502)
  }
}

/** Compares scrambled copies, so that the time it takes says nothing about how much of a guess was right. */
async function isSame(guess: string, right: string) {
  const [one, other] = await Promise.all(
    [guess, right].map(async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))),
  )
  return one!.every((byte, index) => byte === other![index])
}
