import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type SubmitEvent,
} from 'react'
import { useNavigate } from 'react-router'
import { BackIcon } from './icons'
import { text, type Problem } from './text'
import { keepOpen } from './useNewRelease'

/** The problem with each field, by the field's name. `form` is for a problem with no field of its own. */
export type Problems = Record<string, Problem | undefined>

const ProblemsContext = createContext({ problems: {} as Problems, solved: (_name: string) => {} })

interface FormProps {
  title: string
  intro?: string
  /** Which step of signing up this is. */
  step?: number
  /** The address the back arrow leads to. */
  back?: string
  submitLabel: string
  /** For something that can't be undone. */
  danger?: boolean
  /** Returns the problems to show, if there are any. */
  onSubmit: (values: Record<string, string>) => Promise<Problems | void>
  /** Shown below the button. */
  extra?: ReactNode
  children: ReactNode
}

/** A whole screen with one form. */
export function Form({ title, intro, step, back, submitLabel, danger, onSubmit, extra, children }: FormProps) {
  const [problems, setProblems] = useState<Problems>({})
  /** The newest answer to pressing the button. */
  const [answer, setAnswer] = useState<Problems>()
  const [busy, setBusy] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)

  // Tells people who use a screen reader that this is a new screen. Done before the screen can be used, so that it
  // never takes the focus from a field that someone has begun to write in.
  useLayoutEffect(() => heading.current?.focus(), [])

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus()
  }, [answer])

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    setBusy(true)
    try {
      const found = (await onSubmit(values)) ?? {}
      setProblems(found)
      setAnswer(found)
    } finally {
      setBusy(false)
    }
  }

  const solved = useCallback((name: string) => setProblems(({ [name]: _, ...others }) => others), [])

  return (
    <main className="screen form-screen">
      <title>{`${title} · ${text.appName}`}</title>
      {(back || step) && (
        <div className="form-top">
          {back && <BackButton to={back} />}
          {step && <p className="step">{text.signUp.step(step)}</p>}
        </div>
      )}
      <div className="intro">
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {intro && <p>{intro}</p>}
      </div>
      <form {...keepOpen} ref={form} noValidate onSubmit={submit}>
        <ProblemsContext value={{ problems, solved }}>{children}</ProblemsContext>
        <div className="actions">
          {problems.form && <ProblemText problem={problems.form} />}
          <button type="submit" className={danger ? 'button danger' : 'button'} aria-disabled={busy}>
            {submitLabel}
          </button>
          {extra}
        </div>
      </form>
    </main>
  )
}

/** Shown in place of a form until what it needs has been fetched. */
export function FormLoading({ title, back, problem, onRetry }: FormLoadingProps) {
  return (
    <main className="screen form-screen" aria-busy={!problem}>
      <title>{`${title} · ${text.appName}`}</title>
      <div className="form-top">
        <BackButton to={back} />
      </div>
      <h1>{title}</h1>
      {problem && <LoadProblem problem={problem} onRetry={onRetry} />}
    </main>
  )
}

interface FormLoadingProps {
  title: string
  back: string
  problem?: Problem
  onRetry: () => void
}

export function LoadProblem({ problem, onRetry }: { problem: Problem; onRetry: () => void }) {
  return (
    <div className="actions">
      <ProblemText problem={problem} />
      <button type="button" className="button secondary" onClick={onRetry}>
        {text.tryAgain}
      </button>
    </div>
  )
}

export function BackButton({ to }: { to: string }) {
  const navigate = useNavigate()
  return (
    <button type="button" className="icon-button" aria-label={text.back} onClick={() => navigate(to)}>
      <BackIcon />
    </button>
  )
}

export function ProblemText({ problem, id }: { problem: Problem; id?: string }) {
  return (
    <p role="alert" id={id} className="problem">
      {text.problems[problem]}
    </p>
  )
}

type FieldProps = ComponentProps<'input'> & { name: string; label: string; help?: string }

/** Connects a field with its problem and help text, so a screen reader reads them too. */
export function useField(name: string, help?: string) {
  const id = useId()
  const { problems, solved } = useContext(ProblemsContext)
  const problem = problems[name]
  const describedBy = [problem && `${id}-problem`, help && `${id}-help`].filter(Boolean).join(' ')
  return {
    /** Takes the problem away, for a field that is being changed. */
    solved: () => solved(name),
    input: { id, name, 'aria-invalid': !!problem, 'aria-describedby': describedBy || undefined },
    messages: (
      <>
        {problem && <ProblemText problem={problem} id={`${id}-problem`} />}
        {help && (
          <p id={`${id}-help`} className="help">
            {help}
          </p>
        )}
      </>
    ),
  }
}

export function Field({ name, label, help, ...rest }: FieldProps) {
  const { input, messages } = useField(name, help)
  return (
    <div className="field">
      <label htmlFor={input.id}>{label}</label>
      <input {...rest} {...input} required />
      {messages}
    </div>
  )
}

export function TextArea({ name, label, help, ...rest }: ComponentProps<'textarea'> & { name: string; label: string; help?: string }) {
  const { input, messages } = useField(name, help)
  return (
    <div className="field">
      <label htmlFor={input.id}>{label}</label>
      <textarea {...rest} {...input} required />
      {messages}
    </div>
  )
}

export function PasswordField({ name, label, help, ...rest }: FieldProps) {
  const { input, messages } = useField(name, help)
  const [shown, setShown] = useState(false)
  return (
    <div className="field">
      <label htmlFor={input.id}>{label}</label>
      <div className="with-button">
        <input {...rest} {...input} type={shown ? 'text' : 'password'} autoCapitalize="none" required />
        <button type="button" aria-pressed={shown} aria-controls={input.id} onClick={() => setShown(!shown)}>
          {text.showPassword}
        </button>
      </div>
      {messages}
    </div>
  )
}

export function Checkbox({ name, label }: { name: string; label: string }) {
  const { input, messages } = useField(name)
  return (
    <div className="field">
      <label className="checkbox">
        <input {...input} type="checkbox" required />
        {label}
      </label>
      {messages}
    </div>
  )
}
