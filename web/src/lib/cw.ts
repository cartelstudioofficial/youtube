import { api } from './api';

/** Short-lived bearer token that lets CARTEL WAR use the Cartel Play online API. */
interface CartelWarSession {
  token: string;
  expiresAt: number;
  uid: string;
  displayName: string;
}

let cached: CartelWarSession | null = null;
let inflight: Promise<CartelWarSession | null> | null = null;

/** Called when the browser's Cartel Play account changes so another account never reuses a token. */
export function clearCartelWarSessionCache(): void {
  cached = null;
  inflight = null;
}

export async function fetchCartelWarToken(): Promise<string | null> {
  if (cached && cached.expiresAt - 20_000 > Date.now()) return cached.token;
  if (!inflight) {
    inflight = api
      .get<CartelWarSession>('/cw/session')
      .then((data) => {
        cached = data;
        return data;
      })
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  const session = await inflight;
  return session?.token ?? null;
}

/** Builds a game URL with the platform origin and (when signed in) the Cartel Play game token. */
export function cartelGameUrl(playUrl: string, token: string | null, extra?: Record<string, string>): string {
  try {
    const url = new URL(playUrl);
    url.searchParams.set('cpOrigin', window.location.origin);
    if (token) url.searchParams.set('cpToken', token);
    if (extra) {
      for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
    }
    return url.toString();
  } catch {
    return playUrl;
  }
}
