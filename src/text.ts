/** All Danish text that members see. Keep wording here, apart from the logic. */
export const text = {
  appName: 'Svendborgturen',
  testVersion: {
    name: 'Testversion',
    warning: 'Brug kun opdigtede navne og numre.',
    startOver: 'Start forfra',
    noReset: 'Testversion: Vi har ikke sendt en e-mail, så du kan ikke nulstille adgangskoden her endnu.',
    code: 'Testversion: Vi har ikke sendt en e-mail. Skriv 6 tilfældige tal.',
  },
  tabs: {
    label: 'Faner',
    findTrips: 'Find ture',
    myTrips: 'Mine ture',
    myProfile: 'Min profil',
  },
  back: 'Tilbage',
  tryAgain: 'Prøv igen',
  signIn: 'Log ind',
  signOut: 'Log ud',
  email: 'E-mail',
  password: 'Adgangskode',
  newPassword: 'Ny adgangskode',
  passwordHelp: 'Mindst 8 tegn.',
  forgotPassword: 'Glemt adgangskode?',
  name: 'Navn',
  phone: 'Telefon',
  save: 'Gem',
  showPassword: 'Vis',
  continue: 'Fortsæt',
  welcome: {
    from: 'Svendborg',
    to: 'Nyborg',
    title: 'Kør sammen til toget',
    intro: 'Find en ledig plads, eller tag nogen med. Af og for pendlere.',
    signUpFirst: 'Du skal have en profil for at se turene.',
    signUp: 'Opret profil',
  },
  /** The code we email when someone signs up or has forgotten their password. */
  code: {
    send: 'Send kode',
    sentTo: (email: string) => `Vi har sendt en kode til ${email}.`,
    label: 'Kode',
    help: 'Koden har 6 tal og virker i en time.',
    again: 'Send en ny kode',
    sentAgain: 'Vi har sendt en ny kode.',
  },
  signUp: {
    step: (step: number) => `Trin ${step} af 4`,
    otherEmail: 'Brug en anden e-mail',
    email: {
      title: 'Hvad er din e-mail?',
      intro: 'Vi sender en kode, så vi ved, at den er din.',
      help: 'Vi bruger din e-mail til koder og vigtige beskeder om din konto. Når du kører en tur, kan dine passagerer se den. Når du booker en plads, kan chaufføren se den. Det kan ingen andre medlemmer.',
    },
    code: {
      title: 'Skriv koden',
      intro: (email: string) => `Vi har sendt den til ${email}.`,
    },
    password: {
      title: 'Vælg en adgangskode',
      intro: 'Den bruger du, næste gang du logger ind.',
    },
    details: {
      title: 'Fortæl, hvem du er',
      nameHelp:
        'Alle medlemmer kan se dit navn på de ture, du kører. Når du booker en plads, ser kun chaufføren og de andre passagerer det.',
      phoneHelp:
        'Så I kan ringe eller skrive til hinanden om turen. Når du kører, kan dine passagerer se nummeret. Når du booker en plads, kan chaufføren se det. Det kan ingen andre medlemmer.',
      adult: 'Jeg er 18 år eller ældre',
      submit: 'Opret profil',
    },
  },
  forgottenPassword: {
    title: 'Nulstil adgangskode',
    intro: 'Skriv din e-mail, så sender vi en kode.',
    reset: {
      title: 'Vælg en ny adgangskode',
      submit: 'Gem og log ind',
    },
  },
  myProfile: {
    edit: 'Redigér',
    account: 'Konto',
  },
  editProfile: {
    title: 'Redigér profil',
    emailHelp: 'Din e-mail kan ikke ændres.',
    saved: 'Din profil er gemt.',
  },
  changePassword: {
    title: 'Skift adgangskode',
    intro: 'Bagefter bliver du logget ud på dine andre telefoner og computere. Der kan gå op til en time.',
    current: 'Nuværende adgangskode',
    saved: 'Din adgangskode er skiftet.',
  },
  /** What to tell people when something is refused. The names come from the sign-in service, the database and the app. */
  problems: {
    email_address_invalid: 'Skriv en rigtig e-mail, for eksempel navn@eksempel.dk.',
    over_email_send_rate_limit: 'Vi kan ikke sende en kode lige nu. Vent et minut, og prøv igen.',
    over_request_rate_limit: 'Der har været for mange forsøg. Vent fem minutter, og prøv igen.',
    otp_expired: 'Koden er forkert eller for gammel. Prøv igen, eller få en ny.',
    invalid_credentials: 'E-mail eller adgangskode er forkert.',
    current_password_invalid: 'Den nuværende adgangskode er forkert.',
    same_password: 'Det er den adgangskode, du har nu. Vælg en anden.',
    weak_password: 'Adgangskoden skal have mindst 8 tegn.',
    password_too_long: 'Adgangskoden er for lang. Vælg en kortere.',
    password_leaked: 'Adgangskoden er kendt fra et læk på en anden hjemmeside. Vælg en anden.',
    password_not_checked: 'Vi kan ikke tjekke adgangskoden lige nu. Prøv igen om lidt.',
    name_missing: 'Skriv dit navn.',
    name_too_long: 'Navnet må højst have 100 tegn.',
    phone_invalid: 'Skriv et telefonnummer med mindst 8 tal og uden bogstaver.',
    not_adult: 'Du skal være 18 år eller ældre for at være med.',
    test_email_used: 'E-mailen er brugt i en tidligere test. Gå tilbage, og skriv en ny.',
    test_no_reset: 'Testversionen kan ikke sende koder endnu.',
    test_needs_setting: 'Slå "Confirm email" fra i svendborgturen-test hos Supabase, og prøv igen.',
    no_connection: 'Vi kan ikke få forbindelse. Tjek dit internet, og prøv igen.',
    unknown: 'Noget gik galt. Prøv igen om lidt.',
  },
}

export type Problem = keyof typeof text.problems
