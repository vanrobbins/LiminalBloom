# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two co-primary users, ranked equally (Van, 12-03):

- **Floor and stockroom staff (Sales Associates and similar roles).** On a phone, mid-shift, often one-handed. Their job: find any product, see exactly where it goes and how it is presented (side-hung, face-out or folded), and follow the current plan.
- **VM Leads and Store Managers.** On a phone on the floor and on tablet or desktop in the back office. Their job: keep displays matching the plan between monthly planograms (adjust after sellouts, markdowns and new arrivals, publish, review), and run the store's people and roles.

Secondary: company owners and regional managers, mostly on desktop. They manage regions, stores, the shared catalog, company-wide roles, stock sends and weekly logs. Platform admins also use the app, through `/admin`.

## Product Purpose

Most stores get a new planogram once a month, but the floor changes every day. Liminal Bloom gives the whole store team one current answer to where each product goes and how it is shown, and lets the team adjust displays as stock changes instead of improvising. Success means the sales floor and the stockroom agree with the plan, and the plan keeps up with the floor.

## Positioning

The plan keeps up with the floor between monthly planograms. When stock changes, the app shows which display cells are affected or where a new product fits. The team fixes the display on a phone, under the store's review rules, and everyone sees the new location right away. The server referees every change, so the floor and the stockroom always share one current answer. (Core loop: stock changes → the app flags the gaps → the team adjusts on a phone → everyone sees it.)

## Operating Context

- Retail stores: the sales floor and the stockroom, with fixtures (wall bays, racks, frame racks, tables, runs) drawn on a store map.
- A monthly planogram cycle, with drafts, Publish, version history, Quick Adjust between releases, and a review queue when a change needs approval.
- Several people edit the same store at once (live presence, server-checked writes, "Changed on another device").
- Standalone stores and companies (regions, a shared catalog, company-wide roles, volume groups and climate regions, weekly stock logs).
- Roles with switches and ranks (five built-in roles plus custom ones); two-step sign-in for everyone.
- Print and public share links for a planogram or zone.

## Capabilities and Constraints

- Shipped through 0.7.9.5: store map and layout editor, products and search, planograms (draft, publish, history), Quick Adjust, review queue, stock ledger and weekly logs, companies and regions, roles, invitations, presence, print and share, product price, store key rotation.
- Planned: 0.8 tasks, VM scheduling, My Day, Hub cards per permission, spreadsheet import, AI connection and Auto-Build, guided walkthrough. 0.9 adds full branding, animations and a pre-sign-in product website. 1.0 at the end of the term.
- **Binding design constraint (Van, 12-03): phone-first, and every target is at least 44×44 px at every size.**
- Next.js and PostgreSQL (Neon), deployed at liminalbloom.app.
- Terms people use (DECISIONS "Copy & words" holds the exact wording of labels and messages): planogram, fixture, face, placement, presentation (side-hung, face-out, folded), Quick Adjust, Publish, review, run, zone.

## Evidence on Hand

- A demo store seeded with real-looking fixture names and generic products (`scripts/seed-demo/`).
- The project proposal (`docs/projectOutline.md`) and the course context (N423 Database Dev).
- No customers, testimonials, store partners or usage metrics are recorded in the repo.

## Product Principles

1. The floor and the stockroom share one current answer: the server is the referee, and the UI never shows a state the server would refuse.
2. Phone first: the core loop (find a product, adjust a display, publish) must be fast one-handed on a phone; larger screens add room, not features.
3. Feedback sits on the control that caused it; a toast only when the result is out of sight or the work was long.
4. Keep people in control: undo where possible, confirm only destructive actions.

## Accessibility & Inclusion

- Targets of at least 44×44 px everywhere (binding).
- WCAG AA contrast in light and dark themes; every animation respects reduced motion.
