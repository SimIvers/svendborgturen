import { DeviceIcon } from './icons'
import { text } from './text'

/** At the top of every screen on a computer. The app works there too, so nothing is in the way. */
export function ComputerNote() {
  return (
    <aside className="computer-note" aria-labelledby="computer-note-title">
      <DeviceIcon />
      <div>
        <p id="computer-note-title">{text.computer.title}</p>
        {/* The address they are on, so that it is also right in the test version. */}
        <p>{text.computer.explanation(location.host)}</p>
      </div>
    </aside>
  )
}
