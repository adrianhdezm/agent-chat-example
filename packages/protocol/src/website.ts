import { z } from 'zod';

/** A name with a dot in it, so neither this machine nor an address in numbers; after `*.` it takes two parts at least. */
const WEBSITE = /^(?:\*\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
const LOCAL = /\.(?:localhost|local|internal)$/;

/**
 * A website that commands may reach: `example.com` alone, or `*.example.com` for all that is under it. Read from an address too. There
 * is no way to write "all of them".
 */
export const websiteSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((address) => address.replace(/^https?:\/\//, '').replace(/[/?#].*$/, ''))
  .refine(
    (website) => WEBSITE.test(website) && !LOCAL.test(website),
    'Write a website as example.com, or as *.example.com for all that is under it.'
  );

/** The websites the commands in an environment may reach. None means they have no network. */
export const websitesSchema = z
  .array(websiteSchema)
  .max(50, 'There can be up to 50 websites.')
  .refine((websites) => new Set(websites).size === websites.length, 'A website is there twice.');
