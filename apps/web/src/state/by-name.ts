interface Named {
  readonly name: string;
  readonly isBuiltIn: boolean;
}

/** Compares names as people do, which the server's database cannot: "Helper 2" comes before "Helper 10". */
const collator = new Intl.Collator(undefined, { numeric: true });

/** Puts what is built in first, then the rest by name. */
export function byName(one: Named, other: Named): number {
  return Number(other.isBuiltIn) - Number(one.isBuiltIn) || collator.compare(one.name, other.name);
}
