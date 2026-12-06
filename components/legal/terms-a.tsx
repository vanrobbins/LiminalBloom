// Terms of Service text, part 1 of 1 (0.8.10.5 D2). Hand-converted from the reviewed-in-progress draft: each placeholder is a Fill, never a guess.

import Link from "next/link";
import { TERMS_VERSION } from "@liminal-bloom/auth/terms";

import { Fill } from "./fill";

export function TermsPartA() {
  return (
    <>
      <h1>Liminal Bloom Terms of Service</h1>
      <p>Last updated: <Fill>date</Fill> &middot; Version {TERMS_VERSION}</p>
      <p>These terms are an agreement between you and <Fill>operator legal name, e.g. &quot;Van [Surname]&quot; or entity</Fill> (&quot;we&quot;, &quot;us&quot;) for using Liminal Bloom at liminalbloom.app and schedule.liminalbloom.app (the &quot;service&quot;). By creating an account, or by ticking the box at sign-up, you agree to these terms and to our <Link href="/privacy">Privacy Policy</Link>. If you use Liminal Bloom for a store or company, you also agree for it, and you confirm you&apos;re allowed to.</p>
      <h2>1. Who can use it</h2>
      <ul>
        <li>You must be <strong>16 or older</strong>.</li>
        <li>You need an account with a real email address you can receive mail at. Keep your password and sign-in methods safe; you&apos;re responsible for what happens under your account. Tell us at <Fill>security email</Fill> if you think someone else got in.</li>
        <li>One person per account. Don&apos;t share accounts; invite people instead.</li>
      </ul>
      <h2>2. Stores, companies and roles</h2>
      <ul>
        <li>A <strong>store</strong> is created by a person (or by a company). Its top role (Store Manager by default) controls who joins, what each role may do, and can delete the store.</li>
        <li>A <strong>company</strong> groups stores. Companies are approved by us. The company owner controls the company&apos;s stores, catalog and company roles.</li>
        <li>What a store or company puts in belongs to it. When you&apos;re invited to a store, the store decides what you can see and do, and can remove you.</li>
        <li>If you leave or are removed, you lose access to that store&apos;s data. Work you did there stays with the store.</li>
      </ul>
      <h2>3. If you run a store or company</h2>
      <p>When your store or company puts personal data into Liminal Bloom (for example team members&apos; names on a schedule, tasks assigned to people, notes), you&apos;re responsible for that data and we handle it on your behalf. You agree that:</p>
      <ol>
        <li>You have the right to put it in and use it this way, and you&apos;ve told your team, as your local law and your workplace rules require.</li>
        <li>You only put in what the work needs. Don&apos;t put sensitive information (health, ID numbers, pay, home addresses) in names, notes, statuses or tasks.</li>
        <li>You&apos;ll handle requests from your team about their data and we&apos;ll help you (by deleting or exporting what you ask for).</li>
      </ol>
      <p>In return, we will: only use that data to run the service for you; keep it confidential and secure as described in the Privacy Policy; use only the subprocessors listed there and tell you before adding one; tell you without undue delay if a breach affects it; and delete it when you delete it or your store. If your company needs a signed data processing agreement, email <Fill>privacy email</Fill>.</p>
      <h2>4. Acceptable use</h2>
      <p>Don&apos;t:</p>
      <ol>
        <li>Break the law, or use the service to harass, threaten or discriminate against anyone.</li>
        <li>Upload anything you don&apos;t have the right to (others&apos; photos, copyrighted images you have no licence for), or anything illegal, sexual, violent or hateful.</li>
        <li>Put malware, phishing or misleading links in names, notes, products or share links, or use invitations and shares to send spam.</li>
        <li>Try to reach another store&apos;s data, get around roles, limits or two-step sign-in, or test our security without following our <Link href="/security">security page</Link>.</li>
        <li>Scrape, overload or reverse-engineer the service, or resell it without our written agreement.</li>
        <li>Pretend to be someone else, or another store or company.</li>
      </ol>
      <p>We may remove content, pause a store or company, or close an account that breaks these rules. When we can, we&apos;ll tell you why and give you a chance to fix it first.</p>
      <h2>5. Your content</h2>
      <ul>
        <li>You (or your store) keep ownership of what you put in: maps, product data, photos, planograms, schedules, notes.</li>
        <li>You give us permission to store, copy, process and show it only as needed to run the service for you, your store&apos;s members and the people you share it with (share links, shared schedules). This ends when you delete it, except for copies in backups until they expire.</li>
        <li>Share links show a planogram to anyone who has the link (and its gate, if set). You&apos;re responsible for whom you send them to; turn a link off any time.</li>
        <li>Copyright complaints go to <Fill>copyright contact email</Fill>; include what&apos;s infringed, where it is, and your contact details.</li>
      </ul>
      <h2>6. AI features</h2>
      <ul>
        <li>AI features work only if your store connects its own AI account (for example Anthropic). Your store pays that provider directly and uses it under the provider&apos;s own terms, which your store accepts with the provider.</li>
        <li>When someone uses an AI feature, we send the provider only what the feature needs (product details and the guidance typed). We don&apos;t use your data to train models.</li>
        <li>AI suggestions can be wrong. Nothing is saved until a person accepts it; check it before you publish.</li>
        <li>Your store&apos;s managers can see who used AI and how much, and can set limits or remove the connection.</li>
      </ul>
      <h2>7. The schedule app</h2>
      <p>The personal schedule app (schedule.liminalbloom.app) uses the same account. Your personal schedules belong to you; people you share them with can see (or edit, if you allow) them. Names you add of people without accounts are your responsibility (see section 3).</p>
      <h2>8. Email</h2>
      <p>We send email the service needs: confirming your address, password resets, sign-in codes, and invitations or shares someone sent you. We don&apos;t send marketing email without asking you first.</p>
      <h2>9. Price</h2>
      <p>Liminal Bloom is free to use right now <Fill>confirm; note &quot;a student project&quot; if desired</Fill>. If we ever charge for it, we&apos;ll tell you in advance and nothing you&apos;ve already made will be held back.</p>
      <h2>10. Changes and availability</h2>
      <ul>
        <li>The service changes as we build it. We may add, change or remove features. We&apos;ll give notice before removing something stores rely on, when we can.</li>
        <li>We aim to keep the service up but don&apos;t promise it will always be available or error-free. Keep your own copies of anything you can&apos;t lose.</li>
        <li>We may change these terms. If a change matters, we&apos;ll tell you in the app or by email before it takes effect, and ask you to agree again. If you don&apos;t agree, stop using the service and delete your account.</li>
      </ul>
      <h2>11. Ending</h2>
      <ul>
        <li>You can delete your account from your Account page at any time. You&apos;ll first need to hand off or delete stores and companies only you run.</li>
        <li>A store&apos;s top role (or the company owner, for company stores) can delete a store. Deleting is immediate and can&apos;t be undone; ask <Fill>privacy email</Fill> for a copy of your store&apos;s data before deleting if you need one.</li>
        <li>We may suspend or close an account, store or company that breaks these terms, or if we have to stop the service. If we stop the service entirely, we&apos;ll give at least <Fill>30</Fill> days&apos; notice and a way to get your data.</li>
      </ul>
      <h2>12. Disclaimers</h2>
      <p>The service is provided &quot;as is&quot; and &quot;as available&quot;. To the extent the law allows, we disclaim all warranties, including that it is fit for a particular purpose, accurate or uninterrupted. Planograms, stock counts, schedules and AI suggestions are tools; you decide what to do in your store.</p>
      <h2>13. Limit of liability</h2>
      <p>To the extent the law allows, we aren&apos;t liable for indirect, incidental, special or consequential damages, or lost profits, sales or data, and our total liability for any claim about the service is limited to the greater of what you paid us in the 12 months before the claim or US $<Fill>amount, e.g. 50</Fill>. Some places don&apos;t allow these limits, so they may not apply to you.</p>
      <h2>14. Indemnity</h2>
      <p>If you or your store use the service against these terms or the law, or put in data you had no right to, you agree to cover our reasonable costs from claims by others about it. <Fill>reviewer to confirm this fits an individual operator; consider removing for individual users and keeping it for stores and companies.</Fill></p>
      <h2>15. Law and disputes</h2>
      <p>These terms are governed by the laws of <Fill>State of Indiana</Fill>, USA, without regard to conflict-of-law rules. Disputes go to the state or federal courts in <Fill>county</Fill>, Indiana, unless the law where you live gives you the right to bring them at home. Before filing anything, email us at <Fill>contact email</Fill> and give us 30 days to try to fix it.</p>
      <h2>16. Everything else</h2>
      <ul>
        <li>These terms and the Privacy Policy are the whole agreement about the service. If part of them can&apos;t be enforced, the rest still applies. Not enforcing a part isn&apos;t a waiver.</li>
        <li>You can&apos;t transfer these terms without our agreement; we may transfer them to someone who takes over the service and keeps the Privacy Policy, with notice to you.</li>
        <li>Contact: <Fill>operator legal name</Fill> · <Fill>contact email</Fill> · <Fill>mailing address</Fill></li>
      </ul>
    </>
  );
}
