import { useEffect, useRef, type ReactNode } from 'react'
import { keepOpen } from './useNewRelease'

interface SheetProps {
  label: string
  onClose: () => void
  /** Keeps it open while something is being saved. */
  locked?: boolean
  /** What is in it. It gets a function that closes the sheet. */
  children: (close: () => void) => ReactNode
}

/** A dialog that slides up from the bottom. Show it only while it is open. */
export function Sheet({ label, onClose, locked, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  // Closing the dialog itself, before it is removed, moves the focus back to the button that opened it.
  const close = () => {
    if (!locked) dialog.current?.close()
  }

  return (
    <dialog
      {...keepOpen}
      ref={dialog}
      className="sheet"
      aria-label={label}
      onClose={onClose}
      // The Escape key, and the back button on Android.
      onCancel={(event) => locked && event.preventDefault()}
      // A tap on the dialog itself, and not on its content, is on the dark area around it.
      onClick={(event) => event.target === event.currentTarget && close()}
    >
      <div className="sheet-content">{children(close)}</div>
    </dialog>
  )
}
