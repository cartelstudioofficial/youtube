import { SignJWT, jwtVerify } from 'jose';
import { config } from '../config.js';

const ISSUER = 'cartel-play';
const AUDIENCE = 'cartel-war';
const TTL_SECONDS = 60 * 60 * 12;
const SECRET = new TextEncoder().encode(`cw:${config.sessionSecret}`);

export interface CartelWarIdentity {
  uid: string;
  displayName: string;
}

/** Short-lived bearer token that lets the game iframe talk to the Cartel Play API. */
export async function signCartelWarToken(identity: CartelWarIdentity): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = Date.now() + TTL_SECONDS * 1000;
  const token = await new SignJWT({ name: identity.displayName })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject(identity.uid)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt / 1000))
    .sign(SECRET);
  return { token, expiresAt };
}

export async function verifyCartelWarToken(token: string): Promise<CartelWarIdentity | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, SECRET, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    return { uid: payload.sub, displayName: typeof payload.name === 'string' ? payload.name : '' };
  } catch {
    return null;
  }
}
