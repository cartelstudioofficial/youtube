import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { config } from '../config.js';
import { ApiError, cleanText } from './http.js';

/**
 * Google ID tokens are Firebase ID tokens. They are signed by Google and can be
 * verified with the public securetoken JWKS — no service account key is needed.
 */
const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

export interface GoogleIdentity {
  uid: string;
  email: string;
  displayName: string;
}

function stringClaim(payload: JWTPayload, key: string): string {
  const value = payload[key];
  return typeof value === 'string' ? value : '';
}

export async function verifyGoogleIdToken(idToken: string): Promise<GoogleIdentity> {
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(idToken, JWKS, {
      issuer: `https://securetoken.google.com/${config.firebaseProjectId}`,
      audience: config.firebaseProjectId,
      algorithms: ['RS256'],
    }));
  } catch {
    throw new ApiError(401, 'Google sign-in could not be verified. Please try again.', 'invalid_google_token');
  }

  const uid = stringClaim(payload, 'sub');
  const email = stringClaim(payload, 'email').trim().toLowerCase();
  const verified = payload.email_verified === true;
  const provider = (payload.firebase as { sign_in_provider?: unknown } | undefined)?.sign_in_provider;

  if (!uid || !email || !verified || provider !== 'google.com') {
    throw new ApiError(401, 'Google sign-in could not be verified. Please try again.', 'invalid_google_token');
  }

  const rawName = cleanText(stringClaim(payload, 'name'), 60);
  const fallbackName = cleanText(email.split('@')[0] ?? '', 60);
  const displayName = rawName.length >= 2 ? rawName : fallbackName.length >= 2 ? fallbackName : 'Player';

  return { uid, email, displayName };
}
