// Shared by the contract tests: the server the runner started and a signed-in client.
import { OpenDoistClient } from '../../src/api/client';

export const SERVER = process.env.OT_SERVER!;
export const EMAIL = process.env.OT_EMAIL!;
export const PASSWORD = process.env.OT_PASSWORD!;

/** A client signed in the way the app signs in: password → API token. */
export async function signedIn(): Promise<OpenDoistClient> {
  const r = await new OpenDoistClient(SERVER).login(EMAIL, PASSWORD);
  if (!('token' in r)) throw new Error('unexpected 2FA challenge');
  return new OpenDoistClient(SERVER, r.token);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait until `cond` holds, checking every 50 ms. */
export async function until(cond: () => unknown, ms = 5000): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (cond()) return true;
  return !!cond();
}

const pad = (n: number) => String(n).padStart(2, '0');
export function ymd(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A field the server omits when it holds its default reads as that default. */
export const orDefault = <T>(v: T | undefined, d: T) => (v === undefined ? d : v);
