/** The key-derivation labels that encryption.ts and pq.ts use (the wallet has more, for other keys). */
export const KEY_DOMAINS = {
  note: 'bnbp/note/v1',
  selfNote: 'bnbp/self-note/v1',
  pqKem: 'bnbp/pq-kem/v1',
  noteHybrid: 'bnbp/note/hybrid/v1',
  noteSelfLong: 'bnbp/note/self-long/v1',
} as const
