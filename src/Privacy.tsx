import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { BackButton } from './Form'
import { text } from './text'

export const privacyPage = '/privatliv'

/** Leads to the privacy notice. Its back arrow returns to the address given here. */
export function PrivacyLink({ from }: { from: string }) {
  return (
    <Link to={privacyPage} state={{ from }} className="text-button">
      {text.privacy.title}
    </Link>
  )
}

/** The privacy notice. The words are in text.ts. */
export function Privacy() {
  const { from = '/' } = (useLocation().state ?? {}) as { from?: string }
  const heading = useRef<HTMLHeadingElement>(null)

  // Tells people who use a screen reader that this is a new screen, and starts at the top when the last one was scrolled.
  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus()
  }, [])

  return (
    <main className="screen form-screen privacy">
      <title>{`${text.privacy.title} · ${text.appName}`}</title>
      <div className="form-top">
        <BackButton to={from} />
      </div>
      <div className="intro">
        <h1 ref={heading} tabIndex={-1}>
          {text.privacy.title}
        </h1>
        <p>{text.privacy.intro}</p>
      </div>
      {text.privacy.sections.map(({ title, text: before = [], items, after = [], link }) => (
        <section key={title}>
          <h2>{title}</h2>
          {before.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {items && (
            <dl>
              {items.map(({ name, text }) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          )}
          {after.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {link && <a href={link.to}>{link.label}</a>}
        </section>
      ))}
      <p className="help">{text.privacy.changed}</p>
    </main>
  )
}
