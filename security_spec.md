# Security Specification — PlataBús Zacatecas

## 1. Data Invariants
1. Public commuters may read active transit schedules (`corridas`) and live service announcements (`announcements`) without exposing any PII (no emails, phone numbers, or user profiles are stored in public collections).
2. Public visitors may submit improvement proposals to the website suggestion box (`suggestions` `create` only) with strict schema validation, forced initial `status: 'pendiente'`, empty `adminNote`, and server-time timestamps (`request.time`), while `get`/`list`/`update`/`delete` on `suggestions` are strictly restricted to the verified administrator (`request.auth.token.email == 'vizj110601_26@cetis113.edu.mx' && request.auth.token.email_verified == true`).
3. Only the verified administrator may create, update, or delete documents in `corridas`, `announcements`, or triage `suggestions`.
4. Every document write enforces strict key allowlists (`hasAll` + `hasOnly`), string length bounds, numeric ranges, regex ID validation (`^[a-zA-Z0-9_\\-]+$`), bounded arrays (`<= 25`), creator UID integrity (`== request.auth.uid`), and server-time timestamps (`request.time`).
5. View telemetry (`/siteStats/views` and `/dailyViews/{dateId}`) may only be read or listed by the verified administrator. Public clients may only increment `totalViews` and today's `count` strictly by `+1` per write, without modifying `adminViews`, forging large counts, or resetting counters.
6. All unspecified Firestore paths are denied by the top-level default-deny catch-all rule.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/corridas/TR1`.
2. Authenticated non-admin user attempting to update `/corridas/TR1` or read `/suggestions`, `/siteStats/views`, or `/dailyViews/2026-12-17`.
3. Spoofed admin email with `email_verified: false` attempting to create an announcement or read `/suggestions` or `/siteStats/views`.
4. Shadow-field injection on `/corridas/TR1`, `/suggestions/s1`, or `/siteStats/views` (adding `isAdmin: true`).
5. Public visitor attempting to create a `/suggestions/s1` document with pre-set `status: 'implementada'` or non-empty `adminNote`, or attempting to set `totalViews: 9999` or modify `adminViews` on `/siteStats/views`.
6. Resource exhaustion ID (`routeId` or `suggestionId` > 128 chars or containing invalid symbols).
7. Type poisoning on `frequencyMinutes` (sending `"10"` string or `-5` or `999`) or `category: "centro"` (valid categories are strictly `'alimentadora'`, `'troncal'`, `'aeropuerto'`).
8. Unbounded array poisoning on `affectedRoutes` (30 items > max 25).
9. Identity spoofing on `createdByUid` (setting another UID instead of `request.auth.uid`).
10. Client-forged `createdAt` / `lastViewedAt` timestamp not equal to `request.time`.
11. Modifying immutable `routeCode` or `createdAt` / `title` / `message` / `authorName` during admin update.
12. Accessing an undeclared collection `/users/secret` or `/admins/1`.

