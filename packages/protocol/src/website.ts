import { z } from 'zod';

/** A name with a dot in it, so neither this machine nor an address in numbers. */
const HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
/** This machine, or one beside it. A company's own names, as under `.internal`, are fine. */
const LOCAL = /\.(?:localhost|local)$/;

/** Whether this is the name of one computer on a network, in lower case. */
export function isHostname(name: string): boolean {
  return HOSTNAME.test(name) && !LOCAL.test(name);
}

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
    (website) => isHostname(website.replace(/^\*\./, '')),
    'Write a website as example.com, or as *.example.com for all that is under it.'
  );

/** The websites the commands in an environment may reach. None means they have no network. */
export const websitesSchema = z
  .array(websiteSchema)
  .max(50, 'There can be up to 50 websites.')
  .refine((websites) => new Set(websites).size === websites.length, 'A website is there twice.');
