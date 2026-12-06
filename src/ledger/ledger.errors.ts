// Domain errors, not HTTP ones: the use case that posts decides what the caller sees.
export class UnbalancedEntryError extends Error {
  constructor(reason: string) {
    super(`Journal entry rejected: ${reason}`);
    this.name = 'UnbalancedEntryError';
  }
}

export class DuplicateJournalReferenceError extends Error {
  constructor(readonly reference: string) {
    super(`A journal entry with reference ${reference} already exists`);
    this.name = 'DuplicateJournalReferenceError';
  }
}
