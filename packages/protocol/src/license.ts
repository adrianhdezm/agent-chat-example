import { z } from 'zod';

/** A package that Cortex is built with or runs, and what it may be used under. */
export const packageLicenseSchema = z.strictObject({
  name: z.string(),
  version: z.string(),
  /** What the package says it is under, as `MIT`. Null for one with terms of its own, which are then in `text`. */
  license: z.string().nullable(),
  /** The license and the notices the package comes with. Null when it comes with none. */
  text: z.string().nullable(),
  /** Whether Cortex names it itself, and not only a package it uses. */
  isDirect: z.boolean()
});
export type PackageLicense = z.infer<typeof packageLicenseSchema>;

/** What is in `/licenses.json`, which is written as the client is built. */
export const licensesSchema = z.strictObject({
  /** The text of Cortex's own. */
  cortex: z.string(),
  packages: z.array(packageLicenseSchema)
});
export type Licenses = z.infer<typeof licensesSchema>;
