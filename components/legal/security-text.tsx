// /security: how to report a problem, what is in scope and what we protect. Written from the privacy draft's Security
// section; nothing here is new. The mailbox is a Fill until Van has one.

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";

import { Fill } from "./fill";

export function SecurityText() {
  return (
    <>
      <h1>Security</h1>
      <p>Last updated: {TERMS_VERSION}</p>

      <h2>How to report a problem</h2>
      <p>
        Email <Fill>security email</Fill>, or send a Help request if you are signed in. Say what you found, the address of the page
        or the steps to repeat it, and what you saw happen. We answer within 5 working days.
      </p>

      <h2>What is in scope</h2>
      <ul>
        <li>liminalbloom.app and schedule.liminalbloom.app, and the live-editing and share-page services behind them.</li>
        <li>Out of scope: social engineering, denial of service, tests that only send a high volume of requests to hit a limit, other people&apos;s accounts or stores, and services run by other companies.</li>
      </ul>

      <h2>Good faith</h2>
      <p>
        We will not take legal action over research that follows this page, stops as soon as it has shown the problem, and does not keep or share data
        that is not yours. We do not pay rewards.
      </p>

      <h2>What we protect</h2>
      <ul>
        <li>Each store has its own encryption key, locked by a master key kept outside the database.</li>
        <li>The database keeps stores apart with row-level security.</li>
        <li>Passwords are stored hashed, and sessions use secure HTTP-only cookies.</li>
        <li>Two-step sign-in and passkeys are available, and required for some roles.</li>
        <li>All traffic uses HTTPS.</li>
      </ul>

      <h2>For tools that look</h2>
      <p>
        Our <a href="/.well-known/security.txt">security.txt</a> points here.
      </p>
    </>
  );
}
