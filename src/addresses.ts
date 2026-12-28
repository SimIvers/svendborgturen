/**
 * An official Danish address. The parts are separate, so that the house number can be hidden.
 * The town includes the postcode, and sometimes a local place: 'Thurø, 5700 Svendborg'.
 */
export interface Address {
  street: string
  house_number: string
  town: string
}

/** The house number is empty until 24 hours before departure, or if the driver has deleted their account. */
export const addressText = ({ street, house_number, town }: Address) =>
  `${[street, house_number].filter(Boolean).join(' ')}, ${town}`

/** A whole address, or a street that still needs a house number. */
export type Suggestion = { label: string } & ({ address: Address } | { street: string; town?: string })

// The code can be seen by anyone who uses the app. This one is shared by everyone, and will be replaced:
// see "The address search" in docs/releases.md.
const code = import.meta.env.VITE_ADDRESS_SEARCH_CODE || 'adressevaelger123'

/** Faaborg-Midtfyn, Nyborg, Svendborg, Langeland and Ærø. Trips start or end here. */
const municipalities = '0430,0450,0479,0482,0492'

/** The search refuses anything longer. */
export const longestSearch = 73

const shown = 6

interface Hit {
  type: string
  titel: string
  vejnavn?: string
  vejNavn?: string
  husnummer?: string
  postnr?: string
  postdistrikt?: string
}

/** Finds addresses that match what someone has typed so far. Throws if the search is unavailable. */
export async function findAddresses(typed: string): Promise<Suggestion[]> {
  const query = new URLSearchParams({
    tekst: typed.slice(0, longestSearch),
    kommuneKode: municipalities,
    maksimum: '30',
    token: code,
  })
  const response = await fetch(`https://adressevaelger.dk/husnumre/soeg?${query}`, {
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`The address search answered ${response.status}`)
  const { status, fund } = (await response.json()) as { status: string; fund: Hit[] }
  if (status !== 'ok') throw new Error(`The address search answered ${status}`)

  // The search sorts streets with the same name by postcode. Most members live in Svendborg.
  const inSvendborg = (hit: Hit) => Number(hit.postnr === '5700')
  const suggestions = fund
    .sort((a, b) => inSvendborg(b) - inSvendborg(a))
    .flatMap((hit) => suggestionFrom(hit) ?? [])
  // Two streets in the same town can share a name. Both lead to the same house numbers, so one is enough.
  return [...new Map(suggestions.map((suggestion) => [suggestion.label, suggestion])).values()].slice(0, shown)
}

function suggestionFrom(hit: Hit): Suggestion | undefined {
  const street = hit.vejnavn ?? hit.vejNavn
  if (!street) return
  if (hit.type === 'vejnavn') return { label: street, street }
  if (hit.type === 'navngivenvejpostnummer') {
    const town = `${hit.postnr} ${hit.postdistrikt}`
    return { label: `${street}, ${town}`, street, town }
  }
  // The town is only given as the last part of the whole address.
  const start = `${street} ${hit.husnummer}, `
  if (hit.type === 'husnummer' && hit.husnummer && hit.titel.startsWith(start)) {
    const address = { street, house_number: hit.husnummer, town: hit.titel.slice(start.length) }
    return { label: hit.titel, address }
  }
}

/** Opens the address in Google Maps. */
export const mapLink = (address: Address) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText(address))}`
