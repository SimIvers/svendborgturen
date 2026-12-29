import { text } from '../src/text'

export interface Email {
  subject: string
  html: string
  /** For email programs that don't show HTML. Having both also helps against spam filters. */
  plain: string
}

/** supabase/templates/code.html is the same email for a developer's own computer. A test compares them. */
export function codeEmail(code: string): Email {
  const { subject, yourCode, use, ignore, why } = text.emails.code
  return {
    subject,
    html: page([
      `<p style="margin: 0 0 8px">${yourCode}</p>`,
      `<p style="margin: 0 0 24px; font-size: 36px; line-height: 1.2; font-weight: 600; letter-spacing: 0.12em">${code}</p>`,
      `<p style="margin: 0 0 24px">${use}</p>`,
      small(`${why} ${ignore}`),
    ]),
    plain: [text.appName, yourCode, code, use, `${why} ${ignore}`].join('\n\n'),
  }
}

/** Warns someone that their unused account is about to be deleted. */
export function accountWarning(day: string, address: string): Email {
  const { subject, unused, keep, open, nothing, why } = text.emails.unusedAccount
  return {
    subject,
    html: page([
      `<p style="margin: 0 0 16px">${unused}</p>`,
      `<p style="margin: 0 0 24px">${keep(day)}</p>`,
      `<p style="margin: 0 0 24px"><a href="${address}" style="display: inline-block; padding: 14px 24px; border-radius: 12px; background: #17494d; color: #ffffff; font-weight: 600; text-decoration: none">${open}</a></p>`,
      `<p style="margin: 0 0 24px">${nothing}</p>`,
      small(why),
    ]),
    plain: [text.appName, unused, keep(day), address, nothing, why].join('\n\n'),
  }
}

/** Tells the owner that there are new members. NEVER add who they are: the owner's inbox is not one of our services. */
export function newMembersEmail(joined: number, members: number): Email {
  const words = text.emails.newMembers
  return {
    subject: words.subject(joined, members),
    html: page([
      `<p style="margin: 0 0 8px">${words.joined(joined)}</p>`,
      `<p style="margin: 0">${words.members(members)}</p>`,
    ]),
    plain: [text.appName, words.joined(joined), words.members(members)].join('\n\n'),
  }
}

const small = (words: string) => `<p style="margin: 0; color: #53605c">${words}</p>`

const page = (parts: string[]) => `<!doctype html>
<html lang="da">
  <body style="margin: 0; padding: 32px 24px; background: #f2f5f4; color: #17211f; font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 16px; line-height: 1.5">
    <p style="margin: 0 0 24px; font-size: 18px; font-weight: 700">${text.appName}</p>
${parts.map((part) => `    ${part}`).join('\n')}
  </body>
</html>
`
