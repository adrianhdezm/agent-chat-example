/** A setting from `.env`; an empty value, as `.env.example` leaves the keys, is none. */
export function setEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === '' ? undefined : value;
}

/** A setting the server cannot start without. */
export function requireEnv(name: string): string {
  const value = setEnv(name);
  if (value === undefined) {
    throw new Error(`${name} is not set: copy .env.example to .env and fill it in`);
  }
  return value;
}
