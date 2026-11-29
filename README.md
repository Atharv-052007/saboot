# SABOOT

**Know the risks. Report the problem. Verify the fix.**

### Live app: **https://saboot-chi.vercel.app**

Built for **Pune Hacks by Nerds Room**, problem statement **PS01 — SafeRoute** (women, safety and public spaces).

SABOOT ("proof") is a public-space accountability platform. Residents report unsafe infrastructure such as dead streetlights, broken footpaths and unlit underpasses. Departments repair them and upload evidence. A complaint only becomes **Verified Fixed** after two *independent* community members confirm the repair.

> A complaint cannot become a verified repair just because an authority marks it completed.

---

## Try it

Open **https://saboot-chi.vercel.app/login** and either create an account or pick a demo identity (password `demo1234`).

| Demo account | Role |
| --- | --- |
| asha / rohan / meera / kabir / sana `@demo.saboot` | Community members |
| electrical@demo.saboot | Authority: PMC Electrical |
| roads@demo.saboot | Authority: PMC Roads |
| admin@demo.saboot | Platform admin |

Demo accounts can only act on demo records, so they cannot alter real community data.

**Suggested walkthrough**
1. Sign in as a community member and report an issue with a photo.
2. Sign in as the matching authority, then accept the complaint, start work and submit an after-repair photo. Try the "Reused old photo" sample and watch the integrity checks flag it.
3. Sign in as two *other* community members and verify the repair. The verdict is calculated on the server and updates live for everyone.

## Verification rules (enforced on the server)

- The original reporter cannot verify their own complaint.
- The authority that submitted the evidence cannot verify it. Authority and admin accounts cannot vote.
- One vote per user per evidence submission.
- 2 × Fixed → **Verified Fixed**
- 2 × Not fixed → **Closure Not Verified**
- Conflicting votes → **Disputed**
- 1 vote → **Pending Community Verification**
- If two members say Fixed but a photo integrity check failed, the result is **Disputed**.
- Departments can never set a verdict status themselves.

### Photo integrity checks

Each repair photo is compared against every stored photo. Three checks are shown:

- **Exact duplicate:** SHA-256 hash comparison.
- **Visual similarity:** perceptual hash.
- **Capture date:** EXIF date compared with the report date.

These are *supportive signals only*. A flag does not prove fraud, and a pass does not prove a repair happened.

## Features

- Real email/password authentication (Convex Auth) with server-assigned roles: community, authority, admin.
- **Maharashtra-wide reporting map** (Leaflet + OpenStreetMap): search any city, village, street or landmark, click to drop a pin, drag to fine-tune, and confirm. District, city, taluka, locality and street are resolved automatically. Pins outside the Maharashtra boundary are rejected in the browser and on the server.
- Complaint reporting with photo upload to Convex File Storage. Your own device position is used only if you press "I'm at the spot now".
- Authority work queue, status updates and repair evidence submission.
- Independent community verification with automatic verdicts.
- Disputed-closure ledger, escalation queue, corridor comparison and night-walk audit, all computed from live data.
- Real-time updates through Convex reactive queries, with no refresh needed.
- Admin role management and account suspension, an append-only audit log, and rate limiting.

## Community rewards

**How XP is earned.** XP is calculated on the server from records each time it is shown. It is never stored as a counter, so the same activity cannot count twice.

| Activity | XP |
| --- | --- |
| Your report is accepted by the responsible department | +20 |
| Your report's repair is independently verified as fixed | +30 |
| You complete an independent verification (either vote) | +15 |
| Admin adjustment (reason required, audited) | ± |

**Milestones.** These are proposed tiers. Only the two digital rewards, which SABOOT delivers itself, start active. Physical and sponsored tiers stay listed as *Upcoming* until an admin adds stock (and, for sponsored types, links an active, recorded sponsor) and activates them.

| XP | Milestone | Reward | Delivery |
| --- | --- | --- | --- |
| 100 | Reporter | Digital badge | Instant |
| 300 | Guardian | Printable digital certificate with an ID | Instant |
| 700 | Protector | SABOOT merchandise or partner discount | Admin approval |
| 1500 | Community Champion | Sponsored gift voucher | Admin approval |
| 3000 | Elite Guardian | Premium merchandise and recognition | Admin approval |

**Redemption flow.** A reward is Locked, then Unlocked or Available, then Redemption Requested, then Approved (one unit of stock is reserved), then Fulfilled. An admin can reject a request with a reason. XP is only deducted if a reward is explicitly configured to cost XP.

**Monthly champions.** Admins see candidates computed from that month's records and approve winners in four categories: Best Community Contributor, Most Helpful Verifier, Highest Verified Impact and District Community Champion. Vote direction is never scored.

**Fraud controls.**
- Claim limits per member.
- Review signals: the same pair of verifiers repeatedly verifying together, or unusual report volume. These only prompt a human review.
- Admin redemption holds.
- Demo accounts can only claim digital rewards.
- Every reward action is written to the audit log.

Admins manage all of this under **Rewards management**.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite, TypeScript, Tailwind CSS, React Router, Lucide |
| Backend | Convex (database, functions, file storage, cron jobs) |
| Auth | `@convex-dev/auth` (Password provider) |
| Hosting | Vercel (frontend), Convex Cloud (backend) |

## Project structure

```
convex/                 Backend
  schema.ts             Tables and indexes
  auth.ts               Auth and role initialisation
  complaints.ts         Report and authority status updates
  evidence.ts           Repair evidence and integrity checks
  verifications.ts      Voting and verdict calculation
  escalation.ts         Escalations
  users.ts              Admin role and status management
  dashboard.ts          Live snapshot query and feedback
  storage.ts            Upload URLs and photo registration
  demo.ts               Demo accounts and demo data reset
  lib/                  Permissions, validators, verification engine
src/                    Frontend
  services/verification/verdict.ts   Shared verdict rules (unit tested)
  store/                Client store backed by Convex
  pages/                App screens
scripts/                Auth key setup and server-side security checks
tests/                  Unit tests
```

## Run locally

```bash
npm install
npx convex dev          # creates or links a Convex deployment and writes .env.local
node scripts/setup-auth-keys.mjs
npx convex env set SITE_URL http://localhost:5173
npx convex run demo:ensureDemoUsers
npx convex run rewards:seedDefaults
npm run dev
```

Then sign in as `admin@demo.saboot` and use **Users & roles → Reset demo data** to load the demo dataset.

Optional: set `SABOOT_ADMIN_EMAILS` (comma-separated) on the Convex deployment. Accounts that sign up with those emails become admins.

## Tests

```bash
npm test                # verdict rule and Maharashtra boundary unit tests
node scripts/rewards-check.mjs scripts/.demo-ids.json            # reward rules against a dev backend
npm run build           # typecheck and production build
```

## Deploy

```bash
npx convex deploy -y
npx vercel deploy --prod
```

Set `VITE_CONVEX_URL` in Vercel to the production Convex URL.

## Location services

| Purpose | Service | Notes |
| --- | --- | --- |
| Map tiles | OpenStreetMap tile servers | Attribution shown on every map |
| Place search | [Photon](https://photon.komoot.io) | Debounced (400 ms), cached, limited to Maharashtra |
| Address lookup | [Nominatim](https://nominatim.org) | Only after a pin is placed; at most 1 request per second, cached |
| State boundary | OSM relation 1950884 (simplified) | Bundled in `src/data/maharashtra.json` |

These are free community services with fair-use policies and no uptime guarantee. They are fine for a demo, but large-scale production use should move to a self-hosted or commercial tile and geocoding provider.

## Limitations

- Districts and talukas come from OpenStreetMap address data and may be missing for some points; the app shows "Not available" rather than guessing.
- Harassment-hotspot pins are stored at about 100 m precision without a street address.
- Email addresses are not verified (no email provider is configured).
- The perceptual hash and EXIF date are computed in the uploader's browser. Only the stored-file hash is computed by the server.
- Escalations are recorded inside SABOOT only. Nothing is sent to any municipal office.
- Demo complaints and identities are fictional and labelled **DEMO**.
