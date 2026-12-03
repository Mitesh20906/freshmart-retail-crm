const path = require('path');
const { execSync } = require('child_process');
const jwt = require('jsonwebtoken');
const { validateEnv } = require('../../src/config/env');
const {
  JWT_ISSUER,
  JWT_AUDIENCE,
  signAccessToken,
  verifyAccessToken,
} = require('../../src/utils/jwt');

describe('Unit: Environment validation, JWT utilities & Git secret protection', () => {
  test('validateEnv rejects missing, placeholder, or short JWT_SECRET', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: 'postgresql://u:p@localhost:5432/retail_crm_test',
        JWT_SECRET: 'short',
      })
    ).toThrow(/JWT_SECRET/);

    expect(() =>
      validateEnv({
        DATABASE_URL: 'postgresql://u:p@localhost:5432/retail_crm_test',
        JWT_SECRET: 'CHANGE_ME_12345678901234567890123456789012',
      })
    ).toThrow(/JWT_SECRET/);

    expect(() =>
      validateEnv({
        DATABASE_URL: '',
        JWT_SECRET: 'a'.repeat(64),
      })
    ).toThrow(/DATABASE_URL/);
  });

  test('signAccessToken and verifyAccessToken validate signature and claims', () => {
    const token = signAccessToken({ id: 42, role: 'ADMIN' });
    const decoded = verifyAccessToken(token);

    expect(decoded.userId).toBe(42);
    expect(decoded.role).toBe('ADMIN');
    expect(typeof decoded.exp).toBe('number');
  });

  test('verifyAccessToken rejects wrong secret, expired token, and tampered role claims', () => {
    const wrongSecretToken = jwt.sign(
      { role: 'ADMIN' },
      'wrong_secret_with_at_least_32_characters_long',
      {
        algorithm: 'HS256',
        subject: '1',
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        expiresIn: '1h',
      }
    );
    expect(() => verifyAccessToken(wrongSecretToken)).toThrow(/Invalid authentication token/);

    const expiredToken = jwt.sign({ role: 'SALES_STAFF' }, process.env.JWT_SECRET, {
      algorithm: 'HS256',
      subject: '2',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: -10,
    });
    expect(() => verifyAccessToken(expiredToken)).toThrow(/expired/);

    const badRoleClaimToken = jwt.sign({ role: 'SUPERADMIN' }, process.env.JWT_SECRET, {
      algorithm: 'HS256',
      subject: '2',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: '1h',
    });
    expect(() => verifyAccessToken(badRoleClaimToken)).toThrow(/Invalid token claims/);
  });

  test('Git excludes sensitive .env files and tracks none of them', () => {
    const repoRoot = path.resolve(__dirname, '../../..');
    const trackedFiles = execSync('git ls-files', { cwd: repoRoot, encoding: 'utf8' })
      .split(/\r?\n/)
      .filter(Boolean);

    const leakedEnvFiles = trackedFiles.filter(
      (f) => /(^|\/)\.env($|\.)/.test(f) && !/\.env(\.test)?\.example$/.test(f)
    );
    expect(leakedEnvFiles).toEqual([]);

    const ignoredCheck = execSync(
      'git check-ignore backend/.env backend/.env.test frontend/.env.local',
      { cwd: repoRoot, encoding: 'utf8' }
    );
    expect(ignoredCheck).toContain('backend/.env');
    expect(ignoredCheck).toContain('backend/.env.test');
    expect(ignoredCheck).toContain('frontend/.env.local');
  });
});
