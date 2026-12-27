import { Component, useEffect, useRef, type ReactNode } from 'react'
import { text } from './text'

/**
 * Shows a message in place of its screens if one of them crashes while it is drawn. Without this, React removes
 * everything and leaves a blank page. React only offers this as a class. The owner hears about it through main.tsx.
 */
export class CatchCrash extends Component<{ children: ReactNode }> {
  state = { hasCrashed: false }

  static getDerivedStateFromError() {
    return { hasCrashed: true }
  }

  render() {
    return this.state.hasCrashed ? <CrashMessage /> : this.props.children
  }
}

function CrashMessage() {
  const heading = useRef<HTMLHeadingElement>(null)

  // Tells people who use a screen reader what has happened.
  useEffect(() => heading.current?.focus(), [])

  return (
    <main className="screen form-screen">
      <title>{`${text.crash.title} · ${text.appName}`}</title>
      <div className="intro">
        <h1 ref={heading} tabIndex={-1}>
          {text.crash.title}
        </h1>
        <p>{text.crash.explanation}</p>
        <p>{text.crash.check}</p>
      </div>
      {/* From the start and with everything fetched again, because the same screen could crash again. */}
      <button type="button" className="button" onClick={() => window.location.assign('/')}>
        {text.crash.openAgain}
      </button>
    </main>
  )
}
