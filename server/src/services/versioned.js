/**
 * Explicit optimistic locking.
 *
 * Writes the given top-level paths of an already-loaded document, but only if its
 * `__v` still matches what we read. If another request changed the document in the
 * meantime, nothing is written and a VersionError (-> HTTP 409) is thrown, so callers
 * can re-read and retry. This is what stops two cashiers/pharmacists racing on the same
 * invoice or stock record.
 */
export async function commitVersioned(Model, doc, paths) {
  await doc.validate();
  const plain = doc.toObject();
  const $set = {};
  for (const p of paths) $set[p] = plain[p];
  const res = await Model.updateOne({ _id: doc._id, __v: doc.__v }, { $set, $inc: { __v: 1 } });
  if (res.matchedCount === 0) {
    const err = new Error('Version conflict');
    err.name = 'VersionError';
    throw err;
  }
  doc.__v += 1;
  return doc;
}

/** Run `fn` (which should load fresh state and commit) again when it loses a race. */
export async function withRetry(fn, attempts = 5) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (e.name === 'VersionError' && i < attempts - 1) continue;
      throw e;
    }
  }
}

export const INVOICE_PATHS = ['items', 'payments', 'discount', 'taxPercent', 'subtotal', 'taxAmount', 'total', 'paid', 'balance', 'status', 'voidReason'];
