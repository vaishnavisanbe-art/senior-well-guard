# Senior Well Guard — Firestore Security Specification

## 1. Data Invariants
1. **Strict User Ownership (`/users/{userId}`)**: Users may only read and write their own user document (`request.auth.uid == userId`), and may never alter `id`, `role`, or `createdAt` after creation.
2. **Elderly Profile Access (`/elderly_profiles/{seniorId}`)**: Only the elderly owner (`ownerUid == request.auth.uid` or `seniorId == request.auth.uid`) or an authorized care member with an existing `/caregivers/{seniorId}_{request.auth.uid}` link document may read or update an elderly profile.
3. **Caregiver Link Integrity (`/caregivers/{linkId}`)**: Document ID must strictly equal `{seniorId}_{memberId}`, the referenced `elderly_profiles/{seniorId}` document must exist, and only the linked member or senior owner may create or delete the link.
4. **Domain Record Scoping (`medicines`, `health_records`, `appointments`, `emergency_contacts`, `sos_alerts`)**: All reads and writes require verified authentication and care-circle authorization (`canAccessSenior(seniorId)`), plus strict field allowlists (`hasOnly`), type/size checks, and immutable `seniorId` / `createdBy` fields.
5. **Notification Privacy (`/notifications/{notificationId}`)**: Only the addressed `recipientId` (`resource.data.recipientId == request.auth.uid`) may read, mark read, or delete a notification. Creation requires care-circle authorization for the referenced `seniorId`.
6. **Non-PII Care Code Lookup (`/care_codes/{careCode}`)**: Allows exact single-document `get` by authenticated users without exposing email, phone, or medical history, and disallows `list` scraping.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get` or `list` on `/users`, `/elderly_profiles`, `/medicines`, `/health_records`, `/appointments`, `/caregivers`, `/emergency_contacts`, `/sos_alerts`, `/notifications`.
2. Privilege escalation on `/users/{uid}` update attempting to change `role` from `"elderly"` to `"caregiver"` or injecting an extra field `"isAdmin": true`.
3. Cross-tenant `list` query on `/medicines` without filtering to an authorized `seniorId`.
4. Unlinked user reading `/elderly_profiles/{otherSeniorId}` (PII leakage test).
5. Creating `/medicines` with `createdBy != request.auth.uid` (identity spoofing).
6. Creating `/caregivers/{maliciousId}` where `linkId != seniorId + '_' + request.auth.uid` or pointing to a non-existent `elderly_profiles/{seniorId}`.
7. Injecting an oversized 2KB string into `/medicines/{id}` `name` or a >128 char document ID (`isValidId` guard).
8. Updating `/medicines/{id}` to reassign `seniorId` to a different patient.
9. Updating a `resolved` `/sos_alerts/{id}` back to `active` (terminal state lock violation).
10. Creating `/sos_alerts/{id}` with initial status `"resolved"` or `triggeredById != request.auth.uid`.
11. Reading or deleting another user's `/notifications/{id}` where `recipientId != request.auth.uid`.
12. `list` scraping on `/care_codes` or `/users` by an authenticated non-owner.
