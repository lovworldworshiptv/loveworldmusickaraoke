/** One successful generation per Wrap opening, not per card/format or re-render. */
export function createWrapGenerationTracker(record: (id: string) => Promise<void>, id: string = crypto.randomUUID()) {
  let recorded = false;
  let pending: Promise<void> | undefined;
  return {
    record() {
      if (recorded) return Promise.resolve();
      if (pending) return pending;
      pending = record(id).then(() => { recorded = true; }).finally(() => { pending = undefined; });
      return pending;
    },
  };
}