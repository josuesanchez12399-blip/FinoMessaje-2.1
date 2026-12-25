# Security Specification — FinoMessage Verified System

## Data Invariants
1. **Default Deny**: No Firestore path is readable or writable unless explicitly matched and permitted.
2. **Passwordless / Zero PII**: `/users/{userId}` stores only public nickname, short bio, compact avatar, frame preset, online flag, `isVerified`, `isCreator`, and server timestamps. No emails, phone numbers, or addresses are ever stored.
3. **Self-Creation Integrity**: Any newly created `/users/{userId}` must have `uid == request.auth.uid`, `isVerified == false`, `isCreator == false`, and server timestamps `createdAt == request.time`, `updatedAt == request.time`.
4. **Immutable Creator Proof**: `/creators/{creatorId}` can ONLY be created when `creatorId == request.auth.uid` and `keyHash == '82017ad2c5aa33238703e40e71fa7d7370ace3b072fc1aba45cdcf12f7c1e98c'` (SHA-256 of the master key). It can never be listed, updated, or deleted.
5. **Privilege Escalation Prevention**: Regular users can ONLY update `['name', 'nameLower', 'bio', 'avatarUrl', 'framePreset', 'online', 'updatedAt']` on their own profile. They CANNOT modify `isVerified`, `isCreator`, `uid`, `clientId`, or `createdAt`.
6. **Creator Verification Toggle**: Only a verified creator (`exists(/databases/$(database)/documents/creators/$(request.auth.uid))`) may toggle `isVerified` on another user's document (and only `['isVerified', 'updatedAt']`).
7. **Self-Promotion Atomicity**: Promoting one's own `/users/{uid}` to `isCreator: true, isVerified: true` requires `existsAfter(/databases/$(database)/documents/creators/$(request.auth.uid))` in the same atomic batch.
8. **Room Message Integrity**: Messages under `/rooms/{roomId}/messages/{messageId}` require parent room existence via `existsAfter` and enforce `senderUid == request.auth.uid`, bounded `text` (`<= 2000`), and server timestamp `createdAt == request.time`.

## The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Verified Signup**: `POST /users/{uid}` with `isVerified: true` → DENIED.
2. **Self-Creator Signup**: `POST /users/{uid}` with `isCreator: true` → DENIED.
3. **Shadow Field Injection**: `POST /users/{uid}` with extra field `role: "admin"` → DENIED.
4. **Unauthorized Verify Toggle**: Non-creator `PATCH /users/{otherUid}` with `{ isVerified: true }` → DENIED.
5. **Owner Self-Verify Update**: Owner `PATCH /users/{uid}` with `{ isVerified: true }` (no creator proof) → DENIED.
6. **Wrong Master Key Claim**: `POST /creators/{uid}` with wrong `keyHash` → DENIED.
7. **Spoofed Creator UID**: `POST /creators/{otherUid}` with valid `keyHash` → DENIED.
8. **Creator List Scraping**: `LIST /creators` → DENIED.
9. **Identity Spoofing on Profile**: `POST /users/{uid}` with `uid: "otherUser"` → DENIED.
10. **ID Poisoning**: `POST /users/{1.5KB junk string}` → DENIED.
11. **Value Poisoning**: `PATCH /users/{uid}` with `name: 12345` or 500KB `bio` → DENIED.
12. **Client Timestamp Forgery**: `POST /users/{uid}` with forged `createdAt` (`!= request.time`) → DENIED.
