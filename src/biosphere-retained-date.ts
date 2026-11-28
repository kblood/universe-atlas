export function canReapplyBiosphereDate(
  retainedDate: number | undefined,
  draft: string,
  invalid: boolean,
  ready: boolean,
) {
  const draftValue = draft.trim();
  const draftNumber = draftValue === '' ? Number.NaN : Number(draftValue);
  const draftMatchesRetainedDate = Number.isFinite(draftNumber)
    && Number.isInteger(draftNumber)
    && draftNumber === retainedDate;
  return retainedDate !== undefined
    && (!draftMatchesRetainedDate || invalid || !ready);
}
