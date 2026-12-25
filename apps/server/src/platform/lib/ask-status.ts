/**
 * The status an address answers a `GET` with, or `null` when it cannot be reached before the signal. A redirect is a status like any
 * other, and is not followed: the headers can have a key, which is for that address alone.
 */
export async function askStatus(url: string, headers: Readonly<Record<string, string>>, signal: AbortSignal): Promise<number | null> {
  try {
    const response = await fetch(url, { headers, redirect: 'manual', signal });
    await response.body?.cancel();
    return response.status;
  } catch {
    return null;
  }
}
