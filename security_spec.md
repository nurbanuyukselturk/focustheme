# Firestore Security Specification

## 1. Data Invariants
1. A user document `/users/{userId}` can only be read or written by the authenticated, email-verified user whose `request.auth.uid == userId`. Collection-wide `list` on `/users` is forbidden to prevent PII scraping.
2. All subcollection documents under `/users/{userId}/roadmaps/{roadmapId}`, `/users/{userId}/tasks/{taskId}`, and `/users/{userId}/feedbackLogs/{logId}` must carry `ownerId == request.auth.uid` and require parent `/users/{userId}` existence on writes.
3. All `createdAt` fields are immutable and must equal `request.time` on creation; all `updatedAt` fields must equal `request.time` on update.
4. All IDs (`userId`, `roadmapId`, `taskId`, `logId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
5. Every string has an explicit `.size()` bound; every array (`awardedTaskIds`, `weeklyChartMinutes`, `risks`) is strictly bounded in size.
6. Unauthenticated or unverified (`email_verified != true`) requests are denied on every path.
7. User `role` can only be set to the default non-privileged value on profile creation and is immutable for client SDKs (modifiable only via server-side Admin SDK / Cloud Functions). `emailVerified` is never stored or trusted from Firestore; verification relies solely on `request.auth.token.email_verified`.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read of `/users/alice`.
2. Unverified email (`email_verified: false`) write to `/users/alice`.
3. Cross-user read/list of `/users/alice/tasks` by `bob`.
4. Identity spoofing on create: `bob` creating `/users/bob/tasks/t1` with `ownerId: "alice"`.
5. Shadow field injection on create: `/users/alice/tasks/t1` with extra field `isAdmin: true`.
6. Shadow field injection on update: `/users/alice/tasks/t1` with extra field `secretFlag: true`.
7. Immutable field tampering: updating `ownerId` or `createdAt` on `/users/alice/tasks/t1`.
8. Client timestamp spoofing: creating `/users/alice/tasks/t1` with past `createdAt` instead of `request.time`.
9. Oversized string DoS: setting `title` > 240 chars on `/users/alice/tasks/t1`.
10. ID poisoning: creating `/users/alice/tasks/bad$id` with invalid characters.
11. Unbounded array injection: setting `awardedTaskIds` with > 500 elements on `/users/alice/roadmaps/main`.
12. Audit log tampering: updating an existing `/users/alice/feedbackLogs/log1` document.
