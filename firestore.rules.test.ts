// Security verification harness documenting Dirty Dozen assertions against firestore.rules
export const dirtyDozenAssertions = [
  { id: 1, name: 'Unauthenticated read /users/alice', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email write /users/alice', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Cross-user list /users/alice/tasks by bob', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Identity spoofing ownerId=alice by bob', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field isAdmin on create', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Shadow field secretFlag on update', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Immutable ownerId/createdAt mutation', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Client-spoofed createdAt timestamp', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Oversized title > 240 chars', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'ID poisoning bad$id', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Unbounded awardedTaskIds > 500', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Feedback log mutation attempt', expected: 'PERMISSION_DENIED' },
];
