# SABOOT

**Know the risks. Report the problem. Verify the fix.**

### Live app: **https://saboot-chi.vercel.app**

Built for **Pune Hacks by Nerds Room**, problem statement **PS01 — SafeRoute** (women, safety and public spaces).

SABOOT ("proof") is a public-space accountability platform for Maharashtra. Residents report unsafe infrastructure such as dead streetlights, broken footpaths and unlit underpasses. Departments repair them and upload evidence. A complaint only becomes **Verified Fixed** after two *independent* community members confirm the repair.

> A complaint cannot become a verified repair just because an authority marks it completed.

---

## Contents

- [How it works](#how-it-works)
- [Try it](#try-it)
- [Verification rules](#verification-rules)
- [Fake report prevention](#fake-report-prevention)
- [Community rewards](#community-rewards)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Run locally](#run-locally)
- [Tests](#tests)
- [Deploy](#deploy)
- [Location services](#location-services)
- [Limitations](#limitations)

## How it works

```
Citizen reports  ->  Moderator checks it is genuine  ->  Department repairs and uploads proof
                                                              |
        Verified Fixed / Disputed / Not Verified  <-  2 independent residents verify on site
```

1. **Report:** a resident pins the exact spot on a Maharashtra map and attaches a photo.
2. **Moderate:** an admin or the responsible department classifies the report (genuine, duplicate, etc.).
3. **Repair:** the department accepts the complaint, does the work and uploads an after-repair photo. The photo is checked automatically for reuse and tampering.
4. **Verify:** two other residents visit and vote Fixed or Not fixed. The server calculates the verdict.
5. **Reward:** genuine contributions earn XP, levels, badges and real-world milestone rewards.

## Try it

Open **https://saboot-chi.vercel.app/login** and either create an account or pick a demo identity (password `demo1234`).

| Demo account | Role |
| --- | --- |
| asha / rohan / meera / kabir / sana `@demo.saboot` | Community members |
| electrical@demo.saboot | Authority: PMC Electrical |
| roads@demo.saboot | Authority: PMC Roads |
| admin@demo.saboot | Platform admin |

Demo accounts have a public password, so they can only act on demo records and can never change real community data.

**Suggested walkthrough**
1. Sign in as a community member and report an issue with a photo and a map pin.
2. Sign in as the matching authority, accept the complaint, start work and submit an after-repair photo. Try the "Reused old photo" sample and watch the integrity checks flag it.
3. Sign in as two *other* community members and verify the repair. The verdict updates live for everyone.
4. Sign in as the admin and open **Abuse management** and **Rewards management**.

## Verification rules

All rules are enforced inside Convex mutations using the signed-in user's identity. The frontend shows the same rules so ineligible users see the reason before they try.

**Who can vote**
- Any signed-in community member, except:
  - the original reporter;
  - the authority that submitted the repair evidence (authority and admin accounts never vote);
  - a currently suspended member.
- No assignment, district or location requirement.
- Demo accounts cannot vote on real complaints. Real members may verify demo records, but earn no XP for it.
- One vote per user per repair submission. Two different members are required, and duplicate or simultaneous votes are rejected safely (Convex mutations are serializable transactions).

**Verdicts**

| Votes | Result |
| --- | --- |
| 1 vote | Pending Community Verification |
| 2 × Fixed | **Verified Fixed** |
| 2 × Not fixed | **Closure Not Verified** |
| Fixed + Not fixed | **Disputed** |
| 2 × Fixed but a photo check failed | **Disputed** |

Departments can never set a verdict status themselves.

### Photo integrity checks

Each repair photo is compared against every stored photo:

- **Exact duplicate:** SHA-256 of the stored file, computed by the server.
- **Visual similarity:** perceptual hash, catching re-saved, cropped or edited copies.
- **Capture date:** EXIF camera date compared with the report date.

These are *supporting signals only*. A flag does not prove fraud, and a pass does not prove a repair happened.

## Fake report prevention

SABOOT stops intentional fake reporting without scaring off genuine citizens. **The system never decides on its own that a report is fake.**

**Three steps: the app flags it, a human checks it, and only then does a penalty apply.**

### 1. Automatic flags (review only)
When a report is submitted, the server checks for:
- **Burst:** 4 or more reports from one account within 30 minutes.
- **Copy-paste:** identical or very similar text to the user's earlier reports.
- **Reused photo:** the same photo as an earlier report.
- **Possible duplicate:** someone else already reported the same issue nearby (treated as *likely unaware*, not misuse).

Flags only put the complaint in the admin's review queue. They never classify a complaint, change XP or restrict anyone.

### 2. Moderator classification

| Classification | Penalty |
| --- | --- |
| Pending review | — |
| Genuine | None; the reporter earns XP |
| Duplicate | None |
| Insufficient evidence | None |
| Rejected | None |
| **False / misleading** | Counts as an offence |
| **Spam** | Counts as an offence |

- Only an **admin** can confirm False/misleading or Spam, and must record the evidence (at least 15 characters).
- A report is **never** treated as fake just because it is unresolved, hard to verify, has an unclear photo, or verifiers disagree.

### 3. Progressive penalties (admin-configurable)

| Confirmed offence | Default penalty |
| --- | --- |
| 1st | Warning |
| 2nd | 7-day suspension |
| 3rd | 30-day suspension |
| 4th | 90-day suspension |
| 5th and above | Permanent suspension review |

**While suspended**, the member cannot report, verify, add case evidence, earn XP or redeem rewards. They can still sign in, view their complaints and penalty details, and appeal. Expiry is checked against the server clock, so permissions return automatically when it ends. Nothing is deleted.

**XP consequences.** XP earned from a confirmed fake report is reversed with separate ledger entries, so milestone eligibility recalculates automatically. Unfulfilled reward requests cannot be approved or fulfilled during a suspension. Rewards already fulfilled are not taken back automatically.

### Appeals
From **Account standing**, a member can read the reason, write an explanation, attach a photo and track the appeal: **Pending → Under review → Approved / Rejected**.

- **Approved:** the offence is overturned, the suspension lifted, reversed XP restored and the earlier classification put back.
- **Rejected:** the penalty stays.

### Admin dashboard
**Abuse management** shows the flagged queue, open appeals, and each member's complaints, confirmed fakes, pending reviews, warnings, suspension history and current status. Admins can warn, suspend, extend (with a reason), reinstate, review appeals and edit the penalty policy. Every action is written to the audit log.

## Community rewards

**How XP is earned.** XP is credited by backend code only after the underlying activity is verified. Every credit goes into an append-only ledger (`xpEvents`) with a unique event key, so retries can never count twice. Corrections are separate reversal entries.

| Activity | XP | When it is credited |
| --- | --- | --- |
| Complaint approved as genuine | +50 | A moderator marks it genuine; submission alone earns nothing |
| Useful photo and location evidence | +20 | Accepted at moderation; once per complaint |
| Independent verification | +15 | Valid vote recorded; Fixed and Not fixed earn the same |
| Helpful explanation | +10 | An admin accepts the verifier's written explanation |
| Original complaint verified as fixed | +30 | The verdict is Verified Fixed |
| Evidence accepted in a disputed case | +15 | An admin accepts it; once per member per complaint |
| Admin adjustment | ± | Reason required, audited |

Authority and admin accounts never earn community XP, and suspended members earn none.

**Wallet, levels and achievements**
- **Wallet:** total XP, balance, XP this month, XP by category, and full history.
- **Levels:** Observer 0 · Reporter 100 · Guardian 300 · Protector 700 · Community Champion 1500 · Elite Guardian 3000 · Super Guardian 5000.
- **Achievements:** First Report, First Verification, First Verified Fix, Community Watcher, Evidence Contributor, Helpful Citizen, Community Champion, Elite Guardian.
- **Notifications:** level-ups, milestones, achievements and account notices appear under the bell.

**Milestones.** Only the two digital rewards start active. Physical and sponsored tiers stay *Upcoming* until an admin adds stock (and, for sponsored ones, links an active sponsor).

| XP | Milestone | Reward | Delivery |
| --- | --- | --- | --- |
| 100 | Reporter | Digital badge | Instant |
| 300 | Guardian | Printable certificate with an ID | Instant |
| 700 | Protector | SABOOT merchandise or partner discount | Admin approval |
| 1500 | Community Champion | Sponsored gift voucher | Admin approval |
| 3000 | Elite Guardian | Premium merchandise and recognition | Admin approval |

**Redemption flow:** Locked → Available → Requested → Approved (one unit of stock reserved) → Fulfilled. An admin can reject with a reason. XP is only deducted if a reward is configured to cost XP.

**Monthly champions.** Admins approve winners in four categories (Best Community Contributor, Most Helpful Verifier, Highest Verified Impact, District Community Champion) from candidates computed from that month's records. Vote direction is never scored.

## Features

- Real email/password authentication (Convex Auth) with server-assigned roles: community, authority, admin.
- **Maharashtra-wide reporting map** (Leaflet + OpenStreetMap):
  - search any city, village, street or landmark;
  - click to drop a pin and drag to fine-tune;
  - district, city, taluka and locality filled in automatically;
  - pins outside Maharashtra rejected in the browser and on the server.
- Photo upload to Convex File Storage.
- Authority work queue, status updates and repair evidence.
- Independent community verification with automatic verdicts.
- Fake-report detection, progressive suspensions and appeals.
- XP engine, levels, achievements, milestone rewards and monthly champions.
- Disputed-closure ledger, escalation queue, corridor comparison and night-walk audit, all computed from live data.
- Real-time updates through Convex reactive queries.
- Admin role management, append-only audit log and rate limiting.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite, TypeScript, Tailwind CSS, React Router, Lucide |
| Maps | Leaflet, OpenStreetMap, Photon, Nominatim |
| Backend | Convex (database, functions, file storage, cron jobs) |
| Auth | `@convex-dev/auth` (Password provider) |
| Hosting | Vercel (frontend), Convex Cloud (backend) |

## Project structure

```
convex/                    Backend
  schema.ts                Tables and indexes
  auth.ts                  Auth and role initialisation
  complaints.ts            Reporting and authority status updates
  evidence.ts              Repair evidence and integrity checks
  verifications.ts         Voting and verdict calculation
  moderation.ts            Complaint classification, case evidence
  abuse.ts                 Account standing, appeals, admin abuse actions, penalty policy
  rewards.ts               Catalogue, redemptions, champions
  xp.ts                    Wallet and notifications
  escalation.ts            Escalations
  users.ts                 Admin role and status management
  dashboard.ts             Live snapshot query
  storage.ts               Upload URLs and photo registration
  demo.ts                  Demo accounts and demo data reset
  lib/                     Permissions, validators, verification engine, XP ledger, abuse rules
src/                       Frontend
  services/verification/   Shared verdict and eligibility rules (unit tested)
  services/geo/            Search, reverse geocoding, boundary check
  components/              Map, verification, moderation, XP widgets
  pages/                   App screens (incl. Account/Standing, Accountability/AbuseAdmin)
  store/                   Client store backed by Convex
scripts/                   Setup and end-to-end checks against a dev backend
tests/                     Unit tests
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
npm test                                                            # verdict rules and Maharashtra boundary unit tests
npm run build                                                       # typecheck and production build
node scripts/security-check.mjs scripts/.demo-ids.json              # verification and permission rules
node scripts/verification-accounts-check.mjs scripts/.demo-ids.json # reporter / authority / two verifiers end to end
node scripts/abuse-check.mjs scripts/.demo-ids.json                 # fake reports, suspensions, appeals (12 scenarios)
node scripts/xp-check.mjs scripts/.demo-ids.json                    # XP engine
node scripts/rewards-check.mjs scripts/.demo-ids.json               # reward rules
```

The scripts mutate data on the **dev** deployment only. `scripts/.demo-ids.json` (gitignored) maps test account keys to user IDs.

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

These are free community services with fair-use policies and no uptime guarantee. Large-scale production use should move to a self-hosted or commercial provider.

## Limitations

- Districts and talukas come from OpenStreetMap address data and may be missing for some points; the app shows "Not available" rather than guessing.
- Harassment-hotspot pins are stored at about 100 m precision without a street address.
- Email addresses are not verified (no email provider is configured).
- The perceptual hash and EXIF date are computed in the uploader's browser; only the stored-file hash is computed by the server.
- Automated fake-report signals are simple heuristics that support, but never replace, human review.
- Escalations are recorded inside SABOOT only; nothing is sent to any municipal office.
- Demo complaints and identities are fictional and labelled **DEMO**.
