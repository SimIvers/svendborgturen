/** All Danish text that members see. Keep wording here, apart from the logic. */

/** One part of the privacy notice, in the order it is shown. */
interface PrivacySection {
  title: string
  text?: string[]
  items?: { name: string; text: string }[]
  after?: string[]
  link?: { label: string; to: string }
}

const contactEmail = 'hej@svendborgturen.dk'

export const text = {
  appName: 'Svendborgturen',
  testVersion: {
    name: 'Testversion',
    warning: 'Brug kun opdigtede navne og numre.',
    startOver: 'Start forfra',
    email:
      'Skriv en e-mail, der er på listen over tilladte adresser. Skriv +1, +2 og så videre før @, når du vil prøve som en ny person.',
  },
  /** What the app is. On the front page and in My profile. */
  community:
    'Svendborgturen er et fællesskab for nemmere og grønnere pendling. Det koster ikke noget at være med eller at køre med, men tag gerne snacks og dårlige jokes med som passager.',
  contactEmail,
  /** Only on a computer, above every screen. */
  computer: {
    title: 'Svendborgturen er optimeret til telefon',
    explanation: (address: string) =>
      `Åbn ${address} på din telefon. Der kan du også gemme den som app på hjemmeskærmen. Du kan godt fortsætte her på computeren.`,
  },
  tabs: {
    label: 'Faner',
    findTrips: 'Find ture',
    myTrips: 'Mine ture',
    myProfile: 'Min profil',
  },
  back: 'Tilbage',
  close: 'Luk',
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
  address: {
    label: 'Adresse',
    optional: 'Adresse (valgfri)',
    help: 'Din egen adresse eller et sted, hvor du samler op. Vi udfylder den for dig, når du tilbyder en tur. Alle medlemmer kan se vej og by på dine ture, men kun dine passagerer kan se husnummeret, og først 24 timer før afgang.',
    empty: 'Ikke udfyldt',
    suggestions: 'Forslag',
    clearShort: 'Ryd',
    clear: 'Ryd adresse',
    noneFound: 'Vi fandt ingen adresser på Sydfyn og øerne. Tjek stavningen.',
    unavailable: 'Vi kan ikke søge efter adresser lige nu. Prøv igen senere, eller lad feltet stå tomt.',
    use: (address: string) => `Brug ${address}`,
  },
  station: 'Nyborg Station',
  direction: {
    label: 'Retning',
    to_nyborg: 'Til Nyborg',
    from_nyborg: 'Til Svendborg',
  },
  trip: {
    around: (time: string) => `ca. ${time}`,
    seats: (count: number) => 
      count === 0 ? 'Ingen ledige pladser' : count === 1 ? '1 ledig plads' : `${count} ledige pladser`,
    driver: 'Chauffør',
    mine: 'Din tur',
    booked: 'Du er med',
    full: 'Fuldt',
    book: 'Book plads',
    passengers: 'Passagerer',
    call: (name: string) => `Ring til ${name}`,
    sms: (name: string) => `Send sms til ${name}`,
    map: (address: string) => `Vis ${address} på Google Maps`,
    /** For a passenger, and for the driver, who knows the house number. */
    detailsLater: 'Du kan se telefonnummer og husnummer 24 timer før afgang.',
    phonesLater: 'Du kan se telefonnumre 24 timer før afgang.',
  },
  calendar: {
    title: 'Vælg dato',
    today: (day: string) => `${day} (i dag)`,
    tomorrow: (day: string) => `${day} (i morgen)`,
    /** Monday first. */
    weekdays: ['ma', 'ti', 'on', 'to', 'fr', 'lø', 'sø'],
    previous: 'Forrige måned',
    next: 'Næste måned',
    hasTrips: (day: string) => `${day}, der er ture`,
  },
  findTrips: {
    allDays: 'Alle dage',
    none: 'Ingen ture endnu',
    noneThatDay: 'Ingen ture den dag',
    gone: 'Turen er ikke på listen længere. Den er kørt eller aflyst.',
    noneHelp: 'Kører du selv? Så slå din tur op, og tag nogen med.',
  },
  myTrips: {
    driving: 'Du kører',
    notDriving: 'Du har ikke tilbudt nogen ture.',
    joined: 'Du er passager',
    notJoined: 'Du har ikke booket en plads.',
    others: (names: string[]) =>
      names.length ? `Også med: ${names.join(', ')}` : 'Du er den eneste passager indtil videre.',
  },
  bookTrip: {
    title: 'Book en plads?',
    tellsDriver: 'Chaufføren får besked med det samme, hvis notifikationer er slået til.',
    whoSees:
      'Chaufføren kan se dit navn og 24 timer før afgang også dit telefonnummer. De andre passagerer kan kun se dit navn.',
    contactDriver:
      'Turen kører inden for en halv time. Derfor skal du selv ringe eller skrive til chaufføren, så snart du har booket, for at bekræfte turen.',
    /** The driver changed it while the member was deciding. The new time and place are shown above. */
    changed: 'Chaufføren har lige ændret turen. Tjek tid og sted, før du booker.',
    submit: 'Book plads',
    submitAndContact: 'Book, jeg kontakter chaufføren',
    cancel: 'Fortryd',
    saved: 'Du har fået en plads.',
    /** After "too many drivers". */
    canBookAgain: (day: string, time: string) => `Du kan booke hos en ny chauffør igen ${day.toLowerCase()} kl. ${time}.`,
    savedContactDriver: 'Du har fået en plads. Ring eller skriv til chaufføren nu.',
  },
  leaveTrip: {
    open: 'Afmeld min plads',
    title: 'Afmeld din plads?',
    help: 'Pladsen bliver ledig igen med det samme.',
    callAsWell:
      'Der er kort tid til afgang. Ring eller skriv til chaufføren, før du afmelder dig. Bagefter kan du ikke se nummeret længere.',
    message: 'Besked til chaufføren (valgfri)',
    submit: 'Afmeld plads',
    keep: 'Behold pladsen',
    saved: 'Du er afmeldt turen.',
  },
  cancelTrip: {
    open: 'Aflys turen',
    /** Read aloud, because there can be several trips. */
    openLabel: (day: string, time: string) => `Aflys turen ${day} kl. ${time}`,
    title: 'Aflys din tur?',
    help: 'Turen forsvinder fra Find ture med det samme. Du kan ikke fortryde.',
    booked: (count: number) => (count === 1 ? '1 passager har en plads.' : `${count} passagerer har en plads.`),
    callAsWell: 'Der er kort tid til afgang. Ring eller skriv også til dine passagerer, så de når at høre det.',
    message: 'Besked til passagererne (valgfri)',
    submit: 'Aflys turen',
    keep: 'Behold turen',
    saved: 'Din tur er aflyst.',
  },
  cancelledTrip: {
    mark: 'Aflyst',
    yourMessage: 'Din besked',
    driversMessage: 'Besked fra chaufføren',
    passengersTold: 'Dine passagerer får besked.',
    tellPassengers: 'Ring eller skriv selv til dem, der ikke får notifikationer.',
    /** While the driver can't see the numbers yet. */
    passengersToldLater: 'Dem, der ikke får notifikationer, ser det først, når de åbner appen.',
  },
  /** People who only hear about a change if someone calls or texts them. */
  withoutNotifications: {
    mark: 'Får ikke notifikationer',
    title: 'Ring eller skriv selv',
    explanation: (names: string[]) =>
      names.length === 1 ? `${names[0]} får ikke notifikationer.` : 'De her får ikke notifikationer.',
    /** Instead of the two above, more than 24 hours before departure, when nobody can see a number. */
    later: {
      title: 'Ikke alle får besked med det samme',
      explanation: (names: string[]) =>
        names.length === 1
          ? `${names[0]} får ikke notifikationer og ser det først i appen.`
          : `De her får ikke notifikationer og ser det først i appen: ${names.join(', ')}.`,
    },
  },
  /** What has happened on the member's own trips since they last looked. */
  news: {
    title: 'Nyt om dine ture',
    count: (count: number) => (count === 1 ? '1 nyhed' : `${count} nyheder`),
  },
  /** Opens an email to us about a trip. The member can change everything before it is sent. */
  report: {
    link: 'Rapportér misbrug',
    subject: 'Misbrug i Svendborgturen',
    body: (trip: string) => `Hvad skete der, og hvem drejer det sig om?\n\n\n\nTuren: ${trip}`,
    trip: (direction: string, day: string, time: string, driver?: string) =>
      `${direction}, ${day.toLowerCase()} kl. ${time}${driver ? `, chauffør: ${driver}` : ''}`,
  },
  /** A bug or an idea from a member, which becomes public at GitHub. */
  feedback: {
    open: 'Meld en fejl eller del en idé',
    title: 'Fejl eller idé',
    public:
      'Alle kan læse det, du skriver. Det kommer på en offentlig liste på GitHub, hvor vi holder styr på fejl og idéer. Dit navn følger ikke med.',
    leaveOut: 'Skriv ikke navne, telefonnumre eller adresser.',
    kind: 'Hvad gælder det?',
    kinds: {
      bug: { name: 'Fejl', words: 'Hvad skete der?', help: 'Fortæl også, hvad du gjorde lige inden. Højst 1000 tegn.' },
      idea: { name: 'Idé', words: 'Hvad kunne være bedre?', help: 'Højst 1000 tegn.' },
    },
    submit: 'Send',
    private: 'Vil du have svar, eller handler det om et medlem? Så skriv til',
    sent: 'Tak! Din besked er sendt.',
  },
  messageHelp: 'Højst 200 tegn.',
  offerTrip: {
    link: 'Tilbyd tur',
    title: 'Tilbyd en tur',
    day: 'Dato',
    time: 'Afgang',
    hour: 'Time',
    minute: 'Minut',
    arrival: (time: string, toNyborg: boolean) => `Ankomst ca. ${time}${toNyborg ? ' ved Nyborg Station' : ''}.`,
    from: 'Opsamlingssted',
    to: 'Afsætningssted',
    addressHelp: 'Alle medlemmer kan se vej og by. Kun dine passagerer kan se husnummeret, og først 24 timer før afgang.',
    addressUnavailable: 'Vi kan ikke søge efter adresser lige nu. Prøv igen senere.',
    seats: 'Ledige pladser',
    seatsHelp: 'Uden dig selv',
    fewer: 'Færre pladser',
    more: 'Flere pladser',
    submit: 'Slå turen op',
    returnTrip: 'Skal du også hjem igen? Slå hjemturen op som en ny tur.',
    saved: 'Din tur er slået op.',
  },
  newTripAlert: {
    title: { to_nyborg: 'Ny tur til Nyborg', from_nyborg: 'Ny tur til Svendborg' },
    when: (day: string, departure: string, arrival: string) => `${day} kl. ${departure}, ankomst ca. ${arrival}`,
    who: (driver: string, seats: string) => `${driver} kører, ${seats}`,
  },
  /** Notifications about a trip that the member is on. */
  ownTrip: {
    name: { to_nyborg: 'Din tur til Nyborg', from_nyborg: 'Din tur til Svendborg' },
    booked: (passenger: string) => `${passenger} har booket en plads`,
    /** Instead of the name of a passenger who has deleted their account. */
    someone: 'En passager',
    left: (passenger: string) => `${passenger} har afmeldt sig`,
    changed: (trip: string) => `${trip} er ændret`,
    cancelled: (trip: string) => `${trip} er aflyst`,
    when: (day: string, departure: string) => `${day} kl. ${departure}`,
    overlaps: 'Den overlapper nu en anden af dine ture.',
    written: (message: string) => `Besked: ${message}`,
    driver: (name: string) => `Chauffør: ${name}`,
  },
  notifications: {
    title: 'Få besked på telefonen',
    intro: 'Besked om ture kommer som notifikationer. Vi sender den ikke på e-mail.',
    heading: 'Notifikationer',
    guide: 'Guide til iPhone og Android',
    turnOn: 'Slå notifikationer til',
    /** Leads to the explanation, when they are on but don't arrive. */
    seeMore: 'Se mere',
    later: 'Ikke nu',
    /** For members without notifications on this phone. */
    risk: {
      name: 'Du kan overse en aflysning',
      explanation:
        'Denne telefon får ikke besked, når en af dine ture bliver ændret eller aflyst. Du skal selv tjekke Mine ture, før du tager af sted.',
    },
    alerts: 'Besked om nye ture',
    alertsHelp: 'Når andre slår en tur op. Gælder ikke besked om dine egne ture.',
    /** The choice is on from the start, also before the phone is ready. */
    alertsNotYet: 'Kommer først, når notifikationer er slået til på telefonen.',
    /** Whether notifications work on this phone. */
    states: {
      on: { name: 'Slået til på denne telefon', help: 'Du kan slå dem fra i telefonens indstillinger.' },
      failing: {
        name: 'Beskeder når ikke frem til denne telefon',
        help: 'Notifikationer er slået til, men de seneste beskeder kom ikke frem. Vi prøver igen af os selv.',
      },
      off: { name: 'Ikke slået til på denne telefon', help: 'Tryk herunder, og svar ja, når telefonen spørger.' },
      blocked: {
        name: 'Blokeret på denne telefon',
        help: 'Åbn telefonens indstillinger, find Svendborgturen eller din browser under notifikationer, og tillad dem.',
      },
      needs_installing: {
        name: 'Virker ikke i browseren på iPhone',
        help: 'Læg appen på hjemmeskærmen, og åbn den derfra. Så kan du slå notifikationer til.',
      },
      unsupported: {
        name: 'Virker ikke i denne browser',
        help: 'Prøv at åbne Svendborgturen i Chrome på Android eller i Safari på iPhone.',
      },
      not_ready: { name: 'Ikke klar endnu', help: 'Vi er ved at sætte notifikationer op. Prøv igen senere.' },
    },
  },
  installGuide: {
    title: 'Læg appen på hjemmeskærmen',
    choose: 'Vælg din telefon',
    iphone: {
      name: 'iPhone',
      steps: [
        'Åbn siden i Safari, og tryk på Del. Kan du ikke se Del, så tryk først på menuen ved adressen.',
        'Rul ned, og vælg Føj til hjemmeskærm. Lad Åbn som webapp være slået til, og tryk på Tilføj.',
        'Åbn Svendborgturen fra hjemmeskærmen, og log ind. Slå så notifikationer til.',
      ],
      help: 'Det kræver iOS 16.4 eller nyere.',
    },
    android: {
      name: 'Android',
      steps: [
        'Åbn siden i Chrome, og tryk på de tre prikker ved adressen.',
        'Vælg Installer og opret genvej, og tryk på Installer. På nogle telefoner hedder det Føj til startskærm.',
        'Åbn Svendborgturen fra startskærmen.',
      ],
      help: 'På Android kan du også få notifikationer uden at lægge appen på startskærmen.',
    },
  },
  alertsOffer: {
    offer: 'Vil du vide det, når nogen slår en ny tur op?',
    submit: 'Få besked om nye ture',
    on: 'Du får besked, når nogen slår en ny tur op.',
  },
  /** Above the tabs in the app on the home screen, until notifications are on or the member closes it. */
  reminder: {
    label: 'Husk notifikationer',
    explanation: 'Du får ikke besked om ture.',
    turnOn: 'Slå til',
    /** Leads to the explanation, when the phone blocks them. */
    showHow: 'Se hvordan',
    close: 'Luk påmindelsen',
  },
  changeTrip: {
    link: 'Ændr',
    /** Read aloud, because there can be several trips. */
    linkTo: (day: string, time: string) => `Ændr turen ${day} kl. ${time}`,
    title: 'Ændr din tur',
    direction: {
      to_nyborg: 'Turen går til Nyborg. Retningen kan ikke ændres.',
      from_nyborg: 'Turen går til Svendborg. Retningen kan ikke ændres.',
    },
    dayLocked: 'Datoen kan ikke ændres, når nogen har booket. Aflys turen, og slå en ny op, hvis dagen skal være en anden.',
    seats: 'Pladser',
    seatsHelp: (booked: number) => (booked ? `Uden dig selv. ${booked} er booket.` : 'Uden dig selv'),
    submit: 'Gem ændringer',
    saved: 'Din tur er ændret.',
    savedTellPassengers: 'Din tur er ændret. Passagerer med notifikationer får besked.',
  },
  save: 'Gem',
  showPassword: 'Vis',
  continue: 'Fortsæt',
  welcome: {
    from: 'Svendborg',
    to: 'Nyborg',
    title: 'Kør sammen til toget',
    signUpFirst: 'Du skal have en profil for at se turene.',
    signUp: 'Opret profil',
  },
  /** The code we email when someone signs up or has forgotten their password. */
  code: {
    send: 'Send kode',
    sentTo: (email: string) => `Vi har sendt en kode til ${email}.`,
    label: 'Kode',
    help: 'Koden har 6 tal og virker i en time. Kan du ikke finde den, så kig i spam.',
    again: 'Send en ny kode',
    sentAgain: 'Vi har sendt en ny kode.',
  },
  /** The emails themselves. worker/emailTexts.ts puts them together. */
  emails: {
    code: {
      subject: 'Din kode til Svendborgturen',
      yourCode: 'Din kode er:',
      use: 'Skriv den i appen inden for en time. Del den ikke med andre.',
      why: 'Du får denne e-mail, fordi nogen har skrevet din adresse i Svendborgturen for at oprette en profil eller vælge en ny adgangskode.',
      ignore: 'Har du ikke bedt om en kode, kan du se bort fra e-mailen.',
    },
    unusedAccount: {
      subject: 'Vi sletter snart din profil i Svendborgturen',
      unused: 'Du har ikke brugt Svendborgturen i to år. Derfor sletter vi snart din profil og de oplysninger, vi har om dig.',
      keep: (day: string) => `Vil du beholde profilen, skal du åbne appen og logge ind senest ${day.toLowerCase()}.`,
      open: 'Åbn Svendborgturen',
      nothing: 'Vil du ikke være med længere, behøver du ikke gøre noget.',
      why: 'Du får denne e-mail, fordi du har oprettet en profil i Svendborgturen med denne adresse.',
    },
    /** To the owner. */
    newMembers: {
      subject: (joined: number, members: number) =>
        joined === 1 ? `Nyt medlem: I er nu ${members}` : `${joined} nye medlemmer: I er nu ${members}`,
      joined: (joined: number) =>
        joined === 1 ? 'Et nyt medlem har oprettet en profil.' : `${joined} nye medlemmer har oprettet en profil.`,
      members: (members: number) =>
        members === 1 ? 'Svendborgturen har nu 1 medlem.' : `Svendborgturen har nu ${members} medlemmer.`,
    },
  },
  signUp: {
    step: (step: number) => `Trin ${step} af 5`,
    otherEmail: 'Brug en anden e-mail',
    email: {
      title: 'Hvad er din e-mail?',
      intro: 'Vi sender en kode, så vi ved, at den er din.',
      help: 'Vi bruger din e-mail til koder og vigtige beskeder om din konto. Ingen andre medlemmer kan se den.',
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
        'Så I kan ringe eller skrive til hinanden om turen. Når du kører, kan dine passagerer se nummeret 24 timer før afgang. Når du booker en plads, kan chaufføren også. Det kan ingen andre medlemmer.',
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
    improve: 'Gør appen bedre',
    about: 'Om Svendborgturen',
    contact: 'Spørgsmål eller misbrug',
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
  deleteAccount: {
    open: 'Slet min konto',
    title: 'Slet din konto?',
    details:
      'Vi sletter dit navn, telefonnummer, adresse og e-mail med det samme. Det gælder også på de ture, du har været med på.',
    driving: (count: number) =>
      count === 1 ? '1 kommende tur, som du kører, bliver aflyst.' : `${count} kommende ture, som du kører, bliver aflyst.`,
    joined: (count: number) => `Din plads på ${count} ${count === 1 ? 'kommende tur' : 'kommende ture'} bliver ledig.`,
    othersTold: 'De andre på turene får besked, hvis de har slået notifikationer til. Dit navn står ikke i beskeden.',
    signedOut: 'Du bliver logget ud på alle dine telefoner og computere.',
    final: 'Du kan ikke fortryde. Vil du være med igen, kan du oprette en ny profil med samme e-mail.',
    callFirst: {
      title: 'Ring eller skriv først',
      explanation: 'De når måske ikke at se, at du ikke kommer. Når kontoen er slettet, kan du ikke se numrene længere.',
    },
    submit: 'Slet min konto',
    keep: 'Behold min konto',
    done: 'Din konto er slettet.',
  },
  /**
   * The privacy notice. It has to be true: when the app saves something new, shows it to someone else, keeps it for
   * longer or uses another company, change it here in the same pull request, and the date too.
   */
  privacy: {
    title: 'Sådan bruger vi dine oplysninger',
    changed: 'Senest ændret 29. december 2026',
    intro:
      'Vi gemmer kun det, der skal til, for at I kan køre sammen. Vi sælger det ikke, viser ikke reklamer og følger ikke, hvad du laver på nettet.',
    sections: [
      {
        title: 'Hvem er ansvarlig?',
        text: [
          'Simon Iversen står bag Svendborgturen som privatperson og er ansvarlig for dine oplysninger (dataansvarlig). Har du spørgsmål, så skriv til',
        ],
        link: { label: contactEmail, to: `mailto:${contactEmail}` },
      },
      {
        title: 'Hvad gemmer vi, og hvorfor?',
        text: [
          'Du giver os selv oplysningerne. Navn, telefonnummer og e-mail er nødvendige for at være med. Resten bestemmer du over eller opstår, når du bruger appen.',
        ],
        items: [
          { name: 'Navn', text: 'Så I ved, hvem I kører med.' },
          { name: 'Telefonnummer', text: 'Så chauffør og passagerer kan få fat i hinanden.' },
          {
            name: 'E-mail',
            text: 'Til koder, når du opretter dig eller har glemt din adgangskode, og til at advare dig, før en ubrugt konto bliver slettet.',
          },
          { name: 'Adresse, hvis du vil', text: 'Så den er udfyldt, når du tilbyder en tur.' },
          { name: 'Adgangskode', text: 'Den er gemt, så ingen kan læse den, heller ikke os.' },
          {
            name: 'Ture og beskeder',
            text: 'De ture, du kører eller booker, og det, du skriver, når du aflyser eller afmelder dig. Så alle på turen ved, hvad der gælder.',
          },
          {
            name: 'Notifikationer, hvis du slår dem til',
            text: 'En adresse, som din telefon giver os, så vi kan sende dig besked. Du kan slå dem fra igen i telefonens indstillinger.',
          },
          {
            name: 'Din alder og sidste besøg',
            text: 'At du har sagt, at du er mindst 18 år, og hvilken dag du sidst åbnede appen. Så kun voksne er med, og ubrugte konti bliver slettet.',
          },
          {
            name: 'Statistik',
            text: 'Vi tæller, hvor mange der opretter sig, åbner appen, tilbyder ture, booker og lukker deres konto, så vi kan gøre appen bedre. Tallene er samlet for hver måned, viser ikke, hvem der har gjort hvad, og bliver, når en konto slettes. For at tælle rigtigt gemmer vi på din konto, om du har booket en plads før.',
          },
          {
            name: 'Tekniske oplysninger',
            text: 'Når du bruger appen, får vores leverandører din internetadresse (IP) og browsertype. De gemmes sammen med dit login for at beskytte det.',
          },
          {
            name: 'Fejl i appen',
            text: 'Går appen ned, får vi at vide hvor i koden og på hvilken slags telefon, men ikke hvem du er.',
          },
          {
            name: 'Det, du skriver til os',
            text: 'Din e-mail og det, du skriver, så vi kan svare dig.',
          },
          {
            name: 'Fejl og idéer, du sender i appen',
            text: 'Det, du skriver, og om du bruger iPhone eller Android, så vi kan gøre appen bedre. Det bliver offentligt på GitHub, men uden dit navn. På din konto gemmer vi, hvilken dag du sidst sendte noget, og hvor mange gange den dag, så ingen kan fylde listen op.',
          },
        ],
        after: [
          'Loven kræver en grund til at bruge dine oplysninger. Vi bruger de fleste, fordi vi ellers ikke kan levere det, du har tilmeldt dig (databeskyttelsesforordningens artikel 6, stk. 1, litra b). Sikkerhed, fejlrapporter, sikkerhedskopier, statistik, svar på henvendelser og beskyttelse mod misbrug bygger på vores interesse i en tryg app, der virker (litra f). Notifikationer på telefonen kræver, at du siger ja (litra a).',
          'På din telefon gemmer appen, at du er logget ind, hvilke nyheder om dine ture du har set, om du har lukket påmindelsen om notifikationer, og en side, der vises uden internet. Den bruger ikke cookies til reklamer eller statistik.',
        ],
      },
      {
        title: 'Hvem kan se dine oplysninger?',
        text: ['Andre medlemmer kan ikke slå dig op, og de kan aldrig se din e-mail.'],
        items: [
          {
            name: 'Når du kører',
            text: 'Alle medlemmer kan se dit navn, tidspunktet, vej og by. Kun dine passagerer kan se husnummeret og dit telefonnummer, og først 24 timer før afgang.',
          },
          {
            name: 'Når du er passager',
            text: 'Chaufføren kan se dit navn og fra 24 timer før afgang også dit telefonnummer. De andre passagerer kan kun se dit navn.',
          },
          {
            name: 'Får du ikke notifikationer?',
            text: 'Så kan de, der skal have fat i dig om turen, se, at de selv skal ringe eller skrive.',
          },
          {
            name: 'Simon Iversen, der står bag appen',
            text: 'Har adgang til det, der er gemt, og bruger det kun, når det er nødvendigt, for eksempel for at hjælpe dig eller stoppe misbrug. Appen giver besked, hvis nogen aflyser mange ture eller booker hos mange forskellige chauffører.',
          },
        ],
      },
      {
        title: 'Hvor længe gemmer vi dem?',
        items: [
          {
            name: 'Din konto',
            text: 'Indtil du sletter den. Har du ikke brugt den i to år, får du en advarsel på e-mail, og 30 dage efter bliver den slettet.',
          },
          {
            name: 'Dine ture',
            text: '30 dage efter afgang fjerner vi navne, husnummer og beskeder. Tilbage er dato, tid, retning, vej, by, antal pladser og bookinger, og om turen blev aflyst. Det bruger vi til statistik.',
          },
          {
            name: 'Sikkerhedskopier',
            text: 'Vi laver en låst kopi hver nat og sletter den efter 30 dage. Det, der bliver slettet i appen, kan altså ligge i en kopi så længe.',
          },
          {
            name: 'Lukkede konti',
            text: 'I 35 dage gemmer vi en tilfældig kode og tidspunktet, så en sikkerhedskopi ikke bringer kontoen tilbage.',
          },
          {
            name: 'Hvis du bliver fjernet for misbrug',
            text: 'Så gemmer vi din e-mail i en form, der ikke kan læses, så længe appen findes. Den bruges kun til at afvise, at samme e-mail opretter sig igen.',
          },
          {
            name: 'Hvem du har booket hos',
            text: 'For at stoppe folk, der samler på telefonnumre, husker vi i cirka en uge, hvilke chauffører du har booket hos. Det gælder også, hvis du sletter din konto. Din e-mail er da omregnet, så den ikke kan læses.',
          },
          { name: 'Fejlrapporter og liste over sendte e-mails', text: 'Cirka en måned.' },
          { name: 'Det, du skriver til os', text: 'Højst et år efter, at vi har svaret.' },
          {
            name: 'Fejl og idéer, du sender i appen',
            text: 'De bliver på den offentlige liste. Skriv til os, hvis noget skal fjernes.',
          },
        ],
      },
      {
        title: 'Hvilke firmaer hjælper os?',
        text: ['De får kun det, de skal bruge til deres opgave.'],
        items: [
          { name: 'Supabase', text: 'Database og login. Dine oplysninger ligger i EU.' },
          {
            name: 'Cloudflare',
            text: 'Viser appen, sender beskeder og e-mails videre, og videresender det, du skriver til os. Tjekker også, at du er et menneske, når du logger ind eller beder om en kode. Til det får de din internetadresse og oplysninger om din browser.',
          },
          { name: 'Brevo', text: 'Sender vores e-mails. Ligger i EU.' },
          { name: 'GitHub', text: 'Opbevarer sikkerhedskopierne. De er låst, så GitHub ikke kan læse dem. Viser også den offentlige liste med fejl og idéer.' },
          { name: 'Sentry', text: 'Modtager fejlrapporter, som ligger i Tyskland.' },
          { name: 'Microsoft', text: 'Har den indbakke, hvor det, du skriver til os, lander.' },
          {
            name: 'Apple, Google eller din browsers tjeneste',
            text: 'Bringer notifikationer frem til din telefon. Indholdet er låst, så de ikke kan læse det.',
          },
          { name: 'Adressevælger, statens adressesøgning', text: 'Får det, du skriver i et adressefelt.' },
          {
            name: 'Have I Been Pwned',
            text: 'Tjekker, om en ny adgangskode er lækket et andet sted. De får kun 5 tegn af en omregnet udgave, aldrig adgangskoden.',
          },
          { name: 'Google Maps', text: 'Får kun turens adresse, hvis du trykker på kortlinket.' },
        ],
        after: [
          'Nogle af firmaerne kan behandle oplysninger uden for EU, især i USA. Så sker det efter EU’s regler, enten aftalen EU-U.S. Data Privacy Framework eller EU-Kommissionens standardkontrakter.',
        ],
      },
      {
        title: 'Sådan får du dem slettet',
        text: [
          'Åbn Min profil, og vælg Slet min konto. Dit navn, telefonnummer, adresse og e-mail bliver slettet med det samme og forsvinder fra sikkerhedskopierne inden for 30 dage. Kan du ikke logge ind, så skriv til',
        ],
        link: { label: contactEmail, to: `mailto:${contactEmail}` },
      },
      {
        title: 'Dine andre rettigheder',
        text: [
          'Du kan se og rette dine oplysninger under Min profil. Du kan også skrive til os og få en kopi af alt, vi har om dig, bede os om at begrænse brugen af det eller gøre indsigelse. Har du sagt ja til noget, kan du altid sige nej igen. Vi svarer inden for en måned.',
          'Er du utilfreds med, hvordan vi bruger dine oplysninger, kan du klage til Datatilsynet.',
        ],
        link: { label: 'Se, hvordan du klager', to: 'https://www.datatilsynet.dk/borger/klage/saadan-klager-du' },
      },
    ] as PrivacySection[],
  },
  /** Shown in place of a screen that has crashed. */
  crash: {
    title: 'Noget gik galt',
    explanation: 'Der er en fejl i appen, så siden kan ikke vises.',
    check: 'Var du ved at booke, ændre eller aflyse noget, så tjek under Mine ture, om det gik igennem.',
    openAgain: 'Åbn appen igen',
  },
  /** What to tell people when something is refused. The names come from the sign-in service, the database and the app. */
  /** Cloudflare's check of whether someone is a person. Most people never see it. */
  humanCheck: {
    title: 'Bekræft, at du er et menneske',
    cancel: 'Fortryd',
  },
  problems: {
    captcha_failed:
      'Vi kunne ikke bekræfte, at du er et menneske. Prøv igen. Bruger du en reklameblokker, så slå den fra her.',
    email_address_invalid: 'Skriv en rigtig e-mail, for eksempel navn@eksempel.dk.',
    over_email_send_rate_limit: 'Vi kan ikke sende en kode lige nu. Vent et minut, og prøv igen.',
    over_request_rate_limit: 'Der har været for mange forsøg. Vent fem minutter, og prøv igen.',
    otp_expired: 'Koden er forkert eller for gammel. Prøv igen, eller få en ny.',
    invalid_credentials: 'E-mail eller adgangskode er forkert.',
    current_password_invalid: 'Den nuværende adgangskode er forkert.',
    same_password: 'Det er den adgangskode, du har nu. Vælg en anden.',
    weak_password: 'Adgangskoden skal have mindst 8 tegn.',
    password_too_long: 'Adgangskoden er for lang. Vælg en kortere.',
    password_leaked: 'Denne adgangskode er for almindelig. Vælg en anden.',
    password_not_checked: 'Vi kan ikke tjekke adgangskoden lige nu. Prøv igen om lidt.',
    name_missing: 'Skriv dit navn.',
    name_too_long: 'Navnet må højst have 100 tegn.',
    phone_invalid: 'Skriv et dansk telefonnummer med 8 tal.',
    address_not_picked: 'Vælg en adresse på listen, eller lad feltet stå tomt.',
    address_invalid: 'Adressen kan ikke bruges. Vælg en anden på listen, eller lad feltet stå tomt.',
    not_adult: 'Du skal være 18 år eller ældre for at være med.',
    email_refused: 'E-mailen kan ikke bruges til at oprette en profil.',
    day_missing: 'Vælg en dato.',
    time_missing: 'Vælg et tidspunkt.',
    time_skipped: 'Tidspunktet findes ikke den nat, fordi uret stilles frem. Vælg et andet.',
    trip_in_past: 'Tidspunktet er passeret. Vælg et senere.',
    trip_too_far_ahead: 'Du kan højst slå en tur op et år frem.',
    trip_overlaps: 'Du har allerede en tur på det tidspunkt. Vælg et andet, eller se dine ture under Mine ture.',
    too_many_trips: 'Du kan højst have 60 kommende ture. Aflyste ture tæller med, indtil de skulle have kørt.',
    one_trip_a_day:
      'Du kan slå én tur op om dagen i hver retning. Skal tid eller sted være anderledes, så ændr turen under Mine ture. En aflyst tur tæller med, hvis nogen havde booket den.',
    too_many_drivers: 'Du har booket hos 10 forskellige chauffører på 7 dage, og det er det højeste. Ture, du har afmeldt, tæller med.',
    too_many_changes: 'Du har booket eller ændret turen for mange gange, så det kan du ikke gøre igen.',
    address_missing: 'Vælg en adresse på listen.',
    trip_full: 'En anden har lige taget den sidste plads. Find en anden tur.',
    trip_departed: 'Turen er kørt, så det er for sent.',
    trip_cancelled: 'Turen er aflyst.',
    day_locked: 'Der er booket en plads, så datoen kan ikke ændres. Vælg den gamle dato, eller aflys turen, og slå en ny op.',
    seats_booked: 'Der er booket flere pladser, end du har valgt. Vælg flere, eller gå tilbage for at se dine passagerer.',
    trip_not_found: 'Turen findes ikke længere. Find en anden tur.',
    own_trip: 'Du kører selv turen, så du kan ikke booke den.',
    already_booked: 'Du har allerede en plads på turen. Se den under Mine ture.',
    phone_not_connected: 'Telefonen kunne ikke slå notifikationer til. Tjek dit internet, og prøv igen.',
    not_booked: 'Du har ikke længere en plads på turen.',
    booking_overlaps: 'Du er allerede med på en tur på det tidspunkt. Se dine ture under Mine ture.',
    feedback_missing: 'Skriv, hvad du vil fortælle.',
    feedback_too_long: 'Du kan højst skrive 1000 tegn.',
    feedback_failed: `Vi kunne ikke sende din besked. Prøv igen senere, eller skriv til ${contactEmail}.`,
    too_much_feedback: `Du kan sende fem beskeder om dagen. Prøv igen i morgen, eller skriv til ${contactEmail}.`,
    test_email_not_allowed: 'Testversionen må ikke skrive til den adresse. Brug en fra listen ALLOWED_EMAILS hos GitHub.',
    no_connection: 'Vi kan ikke få forbindelse. Tjek dit internet, og prøv igen.',
    unknown: 'Noget gik galt. Prøv igen om lidt.',
  },
}

export type Problem = keyof typeof text.problems
