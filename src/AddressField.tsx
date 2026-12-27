import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { addressText, findAddresses, longestSearch, type Address, type Suggestion } from './addresses'
import { useField } from './Form'
import { PlaceIcon } from './icons'
import { text } from './text'

/** How long someone pauses in their typing before we search. */
const pause = 250

interface AddressFieldProps {
  label: string
  help: string
  defaultValue?: Address
  /** What to say when the search is unavailable. */
  unavailable?: string
}

/**
 * A field where an address is picked from suggestions.
 * The form gets what was typed as `address`, and the parts of a picked address as in `Address`.
 */
export function AddressField({ label, help, defaultValue, unavailable = text.address.unavailable }: AddressFieldProps) {
  const { input: field, messages, solved } = useField('address', help)
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState(defaultValue ? addressText(defaultValue) : '')
  const [picked, setPicked] = useState(defaultValue)
  const [found, setFound] = useState<Suggestion[] | 'unavailable'>()
  /** The suggestion chosen with the arrow keys. */
  const [active, setActive] = useState(-1)

  const canSearch = !picked && typed.trim().length > 1
  useEffect(() => {
    if (!canSearch) return
    let isNewest = true
    const show = (result: Suggestion[] | 'unavailable') => {
      if (!isNewest) return
      setFound(result)
      setActive(-1)
    }
    const timer = setTimeout(() => findAddresses(typed).then(show, () => show('unavailable')), pause)
    return () => {
      isNewest = false
      clearTimeout(timer)
    }
  }, [typed, canSearch])

  function change(value: string, address?: Address) {
    solved()
    setTyped(value)
    setPicked(address)
    if (address || value.trim().length < 2) setFound(undefined)
  }

  function pick(suggestion: Suggestion) {
    if ('address' in suggestion) return change(suggestion.label, suggestion.address)
    // Puts the cursor between the street and the town, ready for the house number.
    const start = `${suggestion.street} `
    flushSync(() => change(suggestion.town ? `${start}, ${suggestion.town}` : start))
    input.current?.focus()
    input.current?.setSelectionRange(start.length, start.length)
  }

  const suggestions = Array.isArray(found) ? found : []
  const isOpen = suggestions.length > 0

  function onKeyDown(event: KeyboardEvent) {
    if (!isOpen) return
    const { length } = suggestions
    if (event.key === 'ArrowDown') setActive((active + 1) % length)
    else if (event.key === 'ArrowUp') setActive(active < 1 ? length - 1 : active - 1)
    else if (event.key === 'Enter' && suggestions[active]) pick(suggestions[active])
    else if (event.key === 'Escape') setFound(undefined)
    else return
    event.preventDefault()
  }

  return (
    <div className="field">
      <label htmlFor={field.id}>{label}</label>
      <div className="with-button">
        <input
          {...field}
          ref={input}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listId : undefined}
          aria-activedescendant={isOpen && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={longestSearch}
          value={typed}
          onChange={(event) => change(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {typed && (
          <button
            type="button"
            aria-label={text.address.clear}
            onClick={() => {
              change('')
              input.current?.focus()
            }}
          >
            {text.address.clearShort}
          </button>
        )}
      </div>
      {picked &&
        Object.entries(picked).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      {isOpen && (
        <ul id={listId} role="listbox" aria-label={text.address.suggestions} className="suggestions">
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.label}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // Keeps the cursor in the field, so the phone's keyboard stays open.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(suggestion)}
            >
              <PlaceIcon />
              {suggestion.label}
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="search-status">
        {found === 'unavailable' && unavailable}
        {found && found.length === 0 && text.address.noneFound}
      </p>
      {found === 'unavailable' && defaultValue && (
        <button
          type="button"
          className="text-button at-start"
          onClick={() => {
            change(addressText(defaultValue), defaultValue)
            input.current?.focus()
          }}
        >
          {text.address.use(addressText(defaultValue))}
        </button>
      )}
      {messages}
    </div>
  )
}
