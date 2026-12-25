// TypeScript (Node.js ESM) — RFC 6238 TOTP (2FA) Generator using native node:crypto

import crypto from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function normalizeTotpSecret(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
}

function decodeBase32(secret: string): Buffer {
  const clean = normalizeTotpSecret(secret);
  let bits = '';
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx >= 0) bits += idx.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secret: string, stepSeconds = 30, digits = 6, nowMs = Date.now()): {
  code: string;
  remainingSeconds: number;
  period: number;
  valid: boolean;
} {
  const clean = normalizeTotpSecret(secret);
  if (clean.length < 8) {
    return { code: '------', remainingSeconds: 0, period: stepSeconds, valid: false };
  }
  const key = decodeBase32(clean);
  if (key.length === 0) {
    return { code: '------', remainingSeconds: 0, period: stepSeconds, valid: false };
  }

  const epochSec = Math.floor(nowMs / 1000);
  const counter = Math.floor(epochSec / stepSeconds);
  const remainingSeconds = stepSeconds - (epochSec % stepSeconds);

  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = (binary % 10 ** digits).toString().padStart(digits, '0');
  return { code: otp, remainingSeconds, period: stepSeconds, valid: true };
}
