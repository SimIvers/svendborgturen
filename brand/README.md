# Logo

The logo is Svendborgsundbroen, the bridge at Svendborg, seen from the shore. The owner chose it on 27 December 2026.

- `logo.svg`: the logo. `src/Logo.tsx` shows it on the front page, at the top of the tabs and while the app opens.
- `logo-small.svg`: the same bridge with fewer and thicker parts, for the browser tab and the notification bar.

After changing either file, run `node scripts/make-icons.ts` to draw the icons in `public/` again. The test version's icons
have a white background and a red TEST strip.

A phone that already has the app on its home screen may keep the old icon:

- **iPhone:** the icon changes when the app is removed from the home screen and added again. That also removes the
  sign-in and the notifications on that phone, so the member signs in and turns notifications on again. Nothing is lost
  from the account.
- **Android:** Chrome offers the new icon in the app's three-dot menu, under "Review app update".

If the icons change again, give the files new names. Chrome uses the name to notice that there is a new icon.
