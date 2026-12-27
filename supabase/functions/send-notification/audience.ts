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