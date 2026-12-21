/** How an action that asks a server ended: with what it gives, or with why it could not, in words for the user. */
export type ActionResult<T = undefined> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

export function succeeded(): ActionResult;
export function succeeded<T>(value: T): ActionResult<T>;
export function succeeded<T>(value?: T): ActionResult<T | undefined> {
  return { ok: true, value };
}

export function failed(message: string): { readonly ok: false; readonly message: string } {
  return { ok: false, message };
}
