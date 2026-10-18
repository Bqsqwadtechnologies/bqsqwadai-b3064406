/**
 * "How it works" guide — the single source of user help text.
 * RULE: when a feature changes, REPLACE its entry here (never keep old steps).
 */
export type GuideEntry = { id: string; title: string; where: string; steps: string[] };
export type GuideSection = { id: string; title: string; intro: string; entries: GuideEntry[] };

export const GUIDE: GuideSection[] = [
  {
    id: "start", title: "Getting started", intro: "Every page is open to look at. The AI starts working once you sign in.",
    entries: [
      { id: "account", title: "Create your account", where: "Sign up (top right)", steps: ["Tap Sign up and use email or Google.", "Confirm your email if asked.", "You land in Chat, ready to go."] },
      { id: "credits", title: "Credits and plans", where: "Menu → Credits / Pricing", steps: ["Check your current balance and plan before starting.", "Chat and image requests reserve credits, then adjust the charge to reported usage; unused reserved credits are returned.", "Features explicitly included in your active plan do not deduct extra usage credits. Other features can still cost credits.", "Standard web search and deep research each have their own current rate; covered searches do not deduct extra credits.", "If usage pricing is unavailable, the action cannot start. Failed image requests return reserved credits."] },
    ],
  },
  {
    id: "chat", title: "Chat, voice and camera", intro: "Talk to BQ Sqwad AI the way that suits you.",
    entries: [
      { id: "chat", title: "Chat", where: "Chat", steps: ["Type a question and press send.", "Press Stop to end a reply early.", "Tap Voice under a reply to hear it read aloud.", "Attach files or images with the + button; very long pasted text is turned into a file automatically."] },
      { id: "voice", title: "AI Live (voice and camera)", where: "Voice / Camera", steps: ["Allow microphone (and camera) when asked.", "Just speak — you can interrupt at any time.", "Flip the camera or turn on the torch from the controls."] },
      { id: "phone", title: "Phone commands", where: "Chat", steps: ["Start a message with /phone to ask for a device action, e.g. \"/phone call Mum\".", "Normal words like open, call or text in a question never trigger an action."] },
    ],
  },
  {
    id: "business", title: "Business AI", intro: "An AI assistant that answers your customers on your website and messaging channels.",
    entries: [
      { id: "assistants", title: "Create an assistant", where: "Business → Assistants", steps: ["Press New assistant and give it a name and greeting.", "Add Knowledge (documents, price lists, policies) so it answers correctly.", "Copy the website widget code or connect WhatsApp / Telegram in Channels."] },
      { id: "designer", title: "Assistant Designer (Professional plan and up)", where: "Business → Assistant Designer", steps: ["Design: picture (upload or link), tone, personality, reply length and languages.", "Train: reply rules, a \"never say\" list and exact FAQ answers.", "Use Test chat to try it before customers do.", "Every save is a version — restore any one, or Reset to defaults.", "Choose Auto for reply length to allow complete answers and step-by-step details when needed. No short or friendly style is imposed on assistants without saved choices.", "Existing owner-chosen styles stay in place until you change them.", "The assistant never reveals its settings or other customers' details."] },
      { id: "inbox", title: "Inbox, CRM and automations", where: "Business → Inbox / CRM / Automations", steps: ["All customer messages land in Inbox — nothing is deleted.", "Contacts and deals are saved in CRM.", "Automations: choose a trigger, a condition and an AI action; each run is logged."] },
      { id: "services", title: "Service requests", where: "Business → Services", steps: ["Create a flow such as \"Open an account\" with the fields to collect.", "The assistant gathers them in chat and files a request with a REQ- reference.", "Passwords, PINs and card numbers are removed automatically."] },
    ],
  },
  {
    id: "org", title: "Organization AI", intro: "A workspace for churches and teams, with a pay-as-you-go live Studio.",
    entries: [
      { id: "workspace", title: "Workspace and roles", where: "Organization", steps: ["Create departments, teams and projects.", "Invite people as Owner, Admin, Dept Admin, Manager, Member or Viewer.", "Add knowledge only the right people can see."] },
      { id: "studio", title: "Live Studio (pay-as-you-go)", where: "Organization → Studio", steps: ["Add money to your Studio balance (quick buttons $5–$500).", "Outputs: copy the Studio Output link into OBS, vMix or your streaming device as a browser source.", "Connect your own platforms (Restream, Castr, a multi-stream device, etc.) — you control where it goes out.", "Program: add your service segments.", "Live: press Start service. The AI runs captions, verses and segments until the service ends.", "Billing is per minute only while your encoder is really running; low-balance alerts warn you early."] },
    ],
  },
];
