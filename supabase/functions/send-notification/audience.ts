/** Free broadcasts include free trials; Premium broadcasts remain paid Premium only. */
export function audienceSubscriptions(segment: string): string[] {
  return segment === "premium" ? ["premium"] : ["free", "trial"];
}

export function audiencePushFilters(segment: string) {
  return audienceSubscriptions(segment).flatMap((value, index) => [
    ...(index ? [{ operator: "OR" }] : []),
    { field: "tag", key: "subscription", relation: "=", value },
  ]);
}

/** Use one request-time snapshot, including expiry exactly at that time. */
export function includesFreeAudience(
  account: { subscription: string; subscription_expiry_date: string | null },
  now: number,
): boolean {
  return audienceSubscriptions("free").includes(account.subscription)
    || (account.subscription_expiry_date !== null
      && Date.parse(account.subscription_expiry_date) <= now);
}

/** Free push uses the resolved inbox IDs, not possibly stale subscription tags. */
export function audiencePushTarget(segment: string, targetIds: string[]) {
  if (segment === "free" || segment === "direct") {
    if (!targetIds.length) return null; // Never fall back to an All broadcast.
    return { external_user_ids: targetIds };
  }
  return segment === "all"
    ? { included_segments: ["All"] }
    : { filters: audiencePushFilters(segment) };
}