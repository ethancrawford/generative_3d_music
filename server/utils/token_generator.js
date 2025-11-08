import crypto from 'crypto';

/**
 * Generate a cryptographically secure access token
 * SERVER-SIDE ONLY
 * @returns {string} 64-character hex token
 */
export function generateAccessToken() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Generate a shorter session token (if needed)
 * @returns {string} 32-character hex token
 */
export function generateSessionToken() {
  return crypto.randomBytes(16).toString('hex');
}
