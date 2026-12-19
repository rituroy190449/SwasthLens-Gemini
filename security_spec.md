# SwasthLens Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Zero Blanket Reads & Strict PII Minimization**: Neither `/users/{userId}` nor `/users/{userId}/checkups/{checkupId}` stores raw PDFs, emails, phone numbers, or street addresses. Every read (`get`, `list`) and write (`create`, `update`, `delete`) requires `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId`.
2. **Master Gate Relational Integrity**: A checkup in `/users/{userId}/checkups/{checkupId}` can only be created, updated, or read when the parent `/users/{userId}` profile document exists and its `uid` matches `request.auth.uid`.
3. **Immutable Ownership & Temporal Integrity**: `uid` and `createdAt` can never be mutated after creation (`incoming().uid == existing().uid` and `incoming().createdAt == existing().createdAt`). `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
4. **System-Generated Clinical Integrity**: AI/tool-decoded clinical arrays (`biomarkers`, `reasoningTrace`, `urgentFlag`, `overallTier`) in `HealthCheckup` are locked after creation; owners can only update `personalNote`, `preferredCuisine`, `dietaryPattern`, `nutritionSwaps`, and `updatedAt` via explicit Action-Based update branches (`affectedKeys().hasOnly(...)`).
5. **Bounded Volumetric Guards**: Every string has an explicit `.size() <= MAX` bound, every ID path variable matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every list enforces strict upper cardinality (`biomarkers <= 60`, `symptoms <= 15`, `reasoningTrace <= 12`, `nutritionSwaps <= 15`, `doctorQuestions <= 10`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)

1. **Unauthenticated Profile Write**: `auth = null`, `create /users/user_1` with valid fields.
2. **Unverified Email Spoof**: `auth = { uid: "user_1", email_verified: false }`, `create /users/user_1`.
3. **Cross-Tenant Identity Spoofing**: `auth = { uid: "attacker_9", email_verified: true }`, `create /users/victim_1/checkups/chk_1` with `uid: "victim_1"`.
4. **Shadow / Ghost Field Injection**: `create /users/user_1` including unauthorized key `"isAdmin": true`.
5. **Orphaned Checkup Without Parent Master Gate**: `create /users/user_no_profile/checkups/chk_1` when `/users/user_no_profile` does not exist.
6. **Path ID Poisoning**: `create /users/user_1/checkups/invalid$id!with spaces` or >128-char ID.
7. **Client Timestamp Forgery**: `create /users/user_1` where `createdAt` is a backdated client timestamp (`request.time - 86400s`).
8. **Immortal Field Mutation**: `update /users/user_1/checkups/chk_1` attempting to overwrite `createdAt` or `uid`.
9. **System-Only Biomarker Tampering on Update**: `update /users/user_1/checkups/chk_1` attempting to mutate `biomarkers` or flip `urgentFlag` from `true` to `false`.
10. **Value Poisoning on Whitelisted Update Key**: `update /users/user_1/checkups/chk_1` changing `personalNote` to a 5,000-character string (`> 500` max) or boolean.
11. **Denial-of-Wallet Array Overflow**: `create /users/user_1/checkups/chk_1` with `65` items in `biomarkers` (`> 60` max) or `0` items in `biomarkers`.
12. **Cross-User Query Scraping (`list`)**: `auth = { uid: "attacker_9", email_verified: true }`, `list /users/victim_1/checkups`.
