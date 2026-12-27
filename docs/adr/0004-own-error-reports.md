# Error reports are put together by our own small file

Crashes are reported to Sentry by `src/errorReports.ts`, not by Sentry's own component. Theirs collects a lot by itself, such as addresses visited, clicks and full error messages, and we would have to find and remove everything personal in it, again after every update. Ours sends only what we add on purpose, so a report can't hold a member's name, phone number, email, address or messages. It is also much smaller, which matters on a phone with a slow connection.

## Consequences

Reports say what went wrong and where in the code, but not what the member did just before. If Sentry changes how it takes reports, we have to change the file ourselves.
