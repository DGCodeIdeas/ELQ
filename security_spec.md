# Eloqui Remote Storage Security Specification

## 1. Data Invariants
1. **User Isolation (PII & Manuscripts)**: Every document under `/users/{userId}/private/profile`, `/users/{userId}/documents/{docId}`, and `/users/{userId}/documents/{docId}/chapters/{chapterId}` is strictly owned by `userId == request.auth.uid`. Cross-user reads, lists, creates, updates, or deletes are unconditionally denied.
2. **Email Verification Mandate**: All remote writes (`create`, `update`, `delete`) require `request.auth.token.email_verified == true` and `request.auth != null`.
3. **Master Gate Parent Integrity**: A `RemoteChapter` under `/users/{userId}/documents/{docId}/chapters/{chapterId}` cannot exist or be modified without a valid parent `RemoteDocument` owned by `request.auth.uid` (verified via `existsAfter`/`getAfter` on write and `exists`/`get` on single-doc read/delete).
4. **Immutable Ownership & Timestamps**: `ownerId`, `id`, `docId`, and `createdAt` are immutable after creation. Server timestamps `createdAt` and `updatedAt` must equal `request.time`.
5. **Bounded Payloads**: Path IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), titles are `1..300` chars, chapter bodies are `<= 700,000` chars, `chapterOrder` is `1..500` IDs, and `customBlacklist` is `<= 200` terms.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Request with `auth == null` reading `/users/userA/documents/doc1`.
2. **Unverified Email Write**: Authenticated user (`email_verified: false`) attempting `create` on `/users/userA/documents/doc1`.
3. **Cross-User Read (IDOR)**: `userB` attempting `get` or `list` on `/users/userA/documents` or `/users/userA/private/profile`.
4. **Cross-User Owner Spoofing**: `userB` writing `/users/userB/documents/doc1` with `ownerId: "userA"`.
5. **Shadow / Ghost Field Injection**: `userA` creating a document with extra undeclared field `isAdmin: true` or `role: "superadmin"`.
6. **Path ID Poisoning**: `userA` writing `/users/userA/documents/${'a'.repeat(500)}` or invalid characters (`../bad`).
7. **Timestamp Forgery**: `userA` creating a document with backdated `createdAt` or `updatedAt` != `request.time`.
8. **Immutable Owner Tampering**: `userA` updating `ownerId` or `createdAt` on an existing document.
9. **Orphaned Chapter Creation**: `userA` creating `/users/userA/documents/nonexistentDoc/chapters/ch1` without a parent document.
10. **Chapter `docId` Mismatch**: `userA` creating `/users/userA/documents/doc1/chapters/ch1` with `docId: "doc2"`.
11. **Oversized Chapter Exhaustion**: `userA` writing a chapter with `content.size() > 700000` or `title` > 300 chars.
12. **Blanket List Scraping**: `userB` running a collection query on `/users/userA/documents` or `/users/userA/documents/doc1/chapters`.
