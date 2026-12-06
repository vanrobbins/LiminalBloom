// Privacy Policy text, part 1 of 1 (0.8.10.5 D2). Hand-converted from the reviewed-in-progress draft: each placeholder is a Fill, never a guess.

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";

import { Fill } from "./fill";

export function PrivacyPartA() {
  return (
    <>
      <h1>Liminal Bloom Privacy Policy</h1>
      <p>Last updated: <Fill>date</Fill> &middot; Version {TERMS_VERSION}</p>
      <p>Liminal Bloom helps retail store teams map their store, keep their products and planograms, plan visual merchandising work and see their day. It runs at liminalbloom.app and schedule.liminalbloom.app. This policy explains what we collect, why, who helps us run the service, how long we keep things, and what you can ask us to do.</p>
      <p>&quot;We&quot; and &quot;us&quot; means <Fill>operator&apos;s legal name, e.g. &quot;Van [Surname], an individual in Indiana, USA&quot; or an entity name</Fill>. Contact: <Fill>privacy email</Fill> or <Fill>mailing address</Fill>.</p>
      <h2>The short version</h2>
      <ul>
        <li>We collect what the app needs to work: your account, what you and your team put into your store, and a little technical data to keep sign-in safe.</li>
        <li>We don&apos;t use analytics, advertising or tracking cookies. We don&apos;t sell or share your personal data for advertising.</li>
        <li>Your store or company decides what goes into its store. For that data we work on its behalf.</li>
        <li>You can download your data and delete your account from your Account page.</li>
      </ul>
      <h2>Who is responsible for what</h2>
      <ul>
        <li><strong>Your account.</strong> We are responsible for your account, your sign-in details, security records, help requests and personal schedules in the schedule app.</li>
        <li><strong>Store and company data.</strong> When your employer or store puts data into Liminal Bloom (staff names on a schedule, tasks, planograms, products, photos, notes), the store or company controls that data and we process it for them. If you have questions about how your store uses it, ask your store first. We&apos;ll help them answer.</li>
      </ul>
      <h2>What we collect</h2>
      <p><strong>Account.</strong> Your name, email address, whether your email is confirmed, your password (stored only as a one-way hash), and your sign-in methods: authenticator-app setup and backup codes (encrypted), passkeys (only the public part; the private key never leaves your device), and devices you chose to trust for 30 days.</p>
      <p><strong>Sign-in and security.</strong> For each signed-in session: when it started, when it ends, your IP address and browser/device description. Records of failed sign-ins and other limits, kept for minutes to a day. Security and access records (&quot;who changed whose role, when&quot;).</p>
      <p><strong>Profile in a store.</strong> The stores and companies you belong to, your role, your short status text (up to 60 characters) and when you were last seen in the app.</p>
      <p><strong>What you and your team create.</strong> Store maps, fixtures, products and their photos, planograms and their history, review notes, stock logs, tasks, VM schedules (which can include the names of team members who don&apos;t have an account), share links, and live editing (who is looking at a fixture right now).</p>
      <p><strong>Invitations.</strong> When someone invites you, we store your email address, who invited you and the role, even if you don&apos;t have an account yet.</p>
      <p><strong>Personal schedules (schedule app).</strong> The schedules you create, the names of people you add to them (names only), and the email addresses you share them with.</p>
      <p><strong>Help requests.</strong> What you write to us and some app context (the page you were on, the store), written by the app, not by you.</p>
      <p><strong>AI features.</strong> If your store connects its own AI account (for example Anthropic), we store the store&apos;s API key encrypted with the store&apos;s own key, the model chosen, and a log of each request: who, when, what feature, how many tokens, and whether it worked. We don&apos;t store the prompt or the answer.</p>
      <p><strong>Spreadsheets you import.</strong> Read in your browser. We keep only the products that come in, never the file.</p>
      <p><strong>What we don&apos;t collect.</strong> Payment details, government ID numbers, precise location, contacts, analytics or advertising identifiers.</p>
      <h2>Why we use it</h2>
      <table>
        <thead>
          <tr><th scope="col">Purpose</th><th scope="col">Data</th><th scope="col">Legal basis (for visitors from the EU/UK)</th></tr>
        </thead>
        <tbody>
          <tr><td>Run the app: sign you in, show your store, save your work, let your team work together</td><td>account, store data, sessions</td><td>contract with you, or with your store</td></tr>
          <tr><td>Keep it safe: stop abuse, detect and investigate break-ins, rate limits, bot checks</td><td>IP, device, security records, Turnstile signals</td><td>legitimate interests (security)</td></tr>
          <tr><td>Send email you need: confirm your address, reset your password, sign-in codes, invitations and shares people send you</td><td>email address, name of who sent it (when safe)</td><td>contract; legitimate interests for invitations</td></tr>
          <tr><td>Answer help requests</td><td>help threads</td><td>contract</td></tr>
          <tr><td>Follow the law and enforce our terms</td><td>records needed for it</td><td>legal obligation; legitimate interests</td></tr>
        </tbody>
      </table>
      <p>We don&apos;t use your data to train AI models, build profiles for advertising, or make decisions about you that have legal effects.</p>
      <h2>Who helps us run Liminal Bloom (subprocessors)</h2>
      <table>
        <thead>
          <tr><th scope="col">Company</th><th scope="col">What for</th><th scope="col">Where</th></tr>
        </thead>
        <tbody>
          <tr><td>Vercel</td><td>hosting both apps, request logs, private file storage for product photos (Vercel Blob)</td><td>United States <Fill>confirm region</Fill></td></tr>
          <tr><td>Neon</td><td>database</td><td><Fill>Neon region, e.g. AWS us-east-2</Fill></td></tr>
          <tr><td>Cloudflare</td><td>live co-editing and share pages (Workers), bot check on sign-up and password reset (Turnstile), DNS</td><td>global network</td></tr>
          <tr><td>Upstash</td><td>rate limits (short-lived counters keyed by IP, email or account)</td><td><Fill>Upstash region</Fill></td></tr>
          <tr><td>Resend</td><td>sending email</td><td>United States</td></tr>
          <tr><td>Your store&apos;s AI provider (e.g. Anthropic)</td><td>AI features, only if your store connects one, under the store&apos;s own account</td><td>the provider&apos;s regions</td></tr>
        </tbody>
      </table>
      <p>They may only use the data to provide their service to us. We&apos;ll update this list before adding a new one; stores that rely on us for staff data get <Fill>30</Fill> days&apos; notice by email.</p>
      <p>We share data otherwise only: within your store or company as its roles allow; with people you share a link or schedule with; if the law requires it (we&apos;ll tell you unless we&apos;re not allowed to); or if the service is transferred to someone else who keeps this policy (we&apos;ll tell you first).</p>
      <h2>Cookies and storage</h2>
      <p>We use only what the app needs to work. No banner is needed because nothing is optional.</p>
      <table>
        <thead>
          <tr><th scope="col">Name</th><th scope="col">Kind</th><th scope="col">What it does</th><th scope="col">How long</th></tr>
        </thead>
        <tbody>
          <tr><td><code>liminal.session_token</code> and related <code>liminal.*</code> cookies</td><td>strictly necessary cookie, shared by liminalbloom.app and schedule.liminalbloom.app</td><td>keeps you signed in; remembers a passed second factor or a trusted device</td><td>until you close the browser, or 7 days with &quot;Keep me signed in&quot;; trusted device 30 days</td></tr>
          <tr><td><code>theme</code></td><td>browser storage</td><td>light or dark</td><td>until you clear it</td></tr>
          <tr><td>builder panel, open groups, recent searches</td><td>browser storage</td><td>remembers layout choices on this device</td><td>until you clear it</td></tr>
          <tr><td>Cloudflare Turnstile</td><td>bot check on sign-up and password reset</td><td>tells people from bots</td><td>see Cloudflare&apos;s Turnstile privacy notice</td></tr>
        </tbody>
      </table>
      <p>We don&apos;t respond to &quot;Do Not Track&quot; or Global Privacy Control differently because we don&apos;t track you or sell data in the first place.</p>
      <h2>How long we keep it</h2>
      <table>
        <thead>
          <tr><th scope="col">Data</th><th scope="col">Kept</th></tr>
        </thead>
        <tbody>
          <tr><td>Your account and sign-in methods</td><td>until you delete your account</td></tr>
          <tr><td>Sessions (with IP and device)</td><td>until 30 days after they end</td></tr>
          <tr><td>Rate-limit counters</td><td>minutes up to one day</td></tr>
          <tr><td>Invitations not accepted</td><td>until 30 days after they expire or are declined</td></tr>
          <tr><td>Security and access records, admin records</td><td>24 months</td></tr>
          <tr><td>Help requests</td><td>24 months after they close, or until you delete your account</td></tr>
          <tr><td>AI request log</td><td>13 months, or until the store is deleted</td></tr>
          <tr><td>Store data (maps, products, planograms, tasks, schedules, photos)</td><td>until the store deletes it or deletes the store; then removed from the database at once and from file storage and live editing within <Fill>30</Fill> days</td></tr>
          <tr><td>Backups</td><td>the database provider keeps point-in-time recovery for <Fill>Neon plan&apos;s restore window, e.g. 7 days</Fill>; deleted data leaves backups when that window passes</td></tr>
          <tr><td>Server logs</td><td>as long as Vercel and Cloudflare keep them on our plan, <Fill>e.g. 1–3 days</Fill></td></tr>
        </tbody>
      </table>
      <p>When you delete your account, work you did inside a store (for example a planogram you published or a task you completed) stays with that store and still shows your name, because it is part of the store&apos;s records. Ask the store if you want it changed.</p>
      <h2>Your choices and rights</h2>
      <p>From your Account page you can change your name, email and password, turn two-step sign-in on or off, remove passkeys, leave a store, <strong>download your data</strong> and <strong>delete your account</strong>.</p>
      <p>You can also email <Fill>privacy email</Fill> to ask us to see, correct, delete or move your data, or to object to something we do. We&apos;ll answer within 30 days and may need to confirm it&apos;s you. For data your store controls, we&apos;ll pass the request to the store or help them answer it. You won&apos;t be treated differently for asking.</p>
      <p>If you&apos;re in the EU or UK you can also complain to your local data protection authority. If you live in a US state with a privacy law, you have the rights that law gives you; we honor the requests above for everyone.</p>
      <h2>If you&apos;re named in someone&apos;s schedule or invited</h2>
      <p>Store managers can put team members&apos; names on a VM schedule, and people can add names to their personal schedules, without those people having an account. Someone may invite your email address to a store or share a schedule with it. The store or person who added you decides about that data; you can ask them, or us, to remove it. An invitation you don&apos;t accept is deleted 30 days after it expires.</p>
      <h2>AI features</h2>
      <p>AI is off unless a store connects its own AI account. When someone in the store uses an AI feature, we send the provider what the feature needs: product names, colors, sizes on the fixture, prices and the short guidance the person typed. We don&apos;t send staff names, emails or schedules. The provider handles it under the store&apos;s own agreement with it; check that provider&apos;s terms for how it uses data (for example, whether it trains on it). Results are suggestions; nothing is saved until a person accepts it.</p>
      <h2>Security</h2>
      <p>Each store has its own encryption key, itself locked by a master key kept outside the database; secrets like AI keys are encrypted with the store&apos;s key. The database keeps stores apart with row-level security. Passwords are hashed, sessions use secure HTTP-only cookies, two-step sign-in and passkeys are available and required for some roles, and all traffic uses HTTPS. No system is perfect: if a breach affects your data we&apos;ll tell you and your store&apos;s managers without undue delay, within 72 hours of confirming it where we can, and notify authorities where the law requires.</p>
      <p>Found a security problem? See <a href="https://liminalbloom.app/security">liminalbloom.app/security</a> or email <Fill>security email</Fill>.</p>
      <h2>Children</h2>
      <p>Liminal Bloom is for people 16 and older at work. We don&apos;t knowingly collect data from anyone under 16. If you believe a child has an account, email us and we&apos;ll delete it.</p>
      <h2>Where data is processed</h2>
      <p>We&apos;re based in the United States and our providers mostly process data there. If you use Liminal Bloom from elsewhere, your data is transferred to the US under our providers&apos; transfer safeguards (such as the EU-US Data Privacy Framework or Standard Contractual Clauses).</p>
      <h2>Changes</h2>
      <p>We&apos;ll post changes here with a new date. If a change matters, we&apos;ll tell you in the app or by email before it takes effect and ask you to agree again where needed.</p>
      <h2>Contact</h2>
      <p><Fill>operator legal name</Fill> · <Fill>privacy email</Fill> · <Fill>mailing address</Fill></p>
    </>
  );
}
