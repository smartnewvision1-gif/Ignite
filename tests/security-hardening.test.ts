import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isBlockedPublicFileName,
  isBlockedPublicRequestPath,
  pruneBlockedFilesFromDir,
} from '../scripts/buildSecurityFilter.mjs';
import {
  getRemainingCooldownSeconds,
  LOCKOUT_DURATION_MS,
  recordThrottledFailure,
  SHORT_COOLDOWN_MS,
  type FailureRecord,
  type FailureStore,
} from '../server/loginThrottle.ts';

function makeMemoryStore(): FailureStore & { map: Map<string, FailureRecord> } {
  const map = new Map<string, FailureRecord>();
  return {
    map,
    getLoginFailure: (key) => map.get(key) ?? null,
    upsertLoginFailure: (key, count, lockedUntil) => {
      map.set(key, { count, lockedUntil });
    },
    clearLoginFailure: (key) => {
      map.delete(key);
    },
  };
}

describe('Build & static private-file protections', () => {
  it('blocks private, dotfile, backup, DB, key, archive, log, and markdown names', () => {
    for (const bad of [
      '.env',
      '.env.local',
      '.env.production',
      '.env.dummy',
      '.htpasswd',
      '.gitignore',
      'backup.sql',
      'backup.sql.bak',
      'ignite.db',
      'ignite.db-wal',
      'site.sqlite',
      'private.key',
      'cert.pem',
      'server.log',
      'export.zip',
      'dump.tar.gz',
      'google_reviews_clean.md',
    ]) {
      expect(isBlockedPublicFileName(bad), `expected blocked: ${bad}`).toBe(true);
    }

    for (const ok of [
      'index.html',
      'robots.txt',
      'sitemap.xml',
      'llms.txt',
      'llms-full.txt',
      'ai-info.json',
      'sw-notifications.js',
      '.htaccess',
      'app-abc123.js',
      'logo.webp',
      'hero.jpg',
    ]) {
      expect(isBlockedPublicFileName(ok), `expected allowed: ${ok}`).toBe(false);
    }
  });

  it('blocks sensitive request paths while permitting normal site files and .well-known', () => {
    for (const bad of [
      '/.env',
      '/.env.production',
      '/.git/HEAD',
      '/assets/.env',
      '/backup.sql',
      '/ignite.db',
      '/private.key',
      '/server.log',
      '/../.env',
      '/%2e%2e/.env',
      '/assets/notes.md',
    ]) {
      expect(isBlockedPublicRequestPath(bad), `expected blocked path: ${bad}`).toBe(true);
    }

    for (const ok of [
      '/',
      '/index.html',
      '/robots.txt',
      '/sitemap.xml',
      '/llms.txt',
      '/ai-info.json',
      '/assets/index-abc123.js',
      '/.well-known/acme-challenge/token123',
      '/access/ignite-owner-7m4x9k',
    ]) {
      expect(isBlockedPublicRequestPath(ok), `expected allowed path: ${ok}`).toBe(false);
    }
  });

  it('prunes dummy private files and hidden dirs from build output while keeping public assets', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ignite-sec-test-'));
    try {
      fs.mkdirSync(path.join(tmp, 'assets'), { recursive: true });
      fs.mkdirSync(path.join(tmp, '.git'), { recursive: true });
      fs.mkdirSync(path.join(tmp, '.well-known'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'index.html'), '<h1>OK</h1>');
      fs.writeFileSync(path.join(tmp, '.htaccess'), 'Require all denied');
      fs.writeFileSync(path.join(tmp, '.env.dummy'), 'FAKE=1');
      fs.writeFileSync(path.join(tmp, 'backup.sql.bak'), '-- dummy');
      fs.writeFileSync(path.join(tmp, 'private.key'), 'DUMMY');
      fs.writeFileSync(path.join(tmp, '.git', 'config'), '[core]');
      fs.writeFileSync(path.join(tmp, 'assets', 'app.js'), 'console.log(1)');
      fs.writeFileSync(path.join(tmp, 'assets', 'notes.md'), '# private');
      fs.writeFileSync(path.join(tmp, '.well-known', 'test.txt'), 'ok');

      const removed = pruneBlockedFilesFromDir(tmp);
      expect(removed.length).toBeGreaterThanOrEqual(5);

      expect(fs.existsSync(path.join(tmp, 'index.html'))).toBe(true);
      expect(fs.existsSync(path.join(tmp, '.htaccess'))).toBe(true);
      expect(fs.existsSync(path.join(tmp, 'assets', 'app.js'))).toBe(true);
      expect(fs.existsSync(path.join(tmp, '.well-known', 'test.txt'))).toBe(true);

      expect(fs.existsSync(path.join(tmp, '.env.dummy'))).toBe(false);
      expect(fs.existsSync(path.join(tmp, 'backup.sql.bak'))).toBe(false);
      expect(fs.existsSync(path.join(tmp, 'private.key'))).toBe(false);
      expect(fs.existsSync(path.join(tmp, '.git'))).toBe(false);
      expect(fs.existsSync(path.join(tmp, 'assets', 'notes.md'))).toBe(false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('Progressive login delay & lockout policy', () => {
  it('triggers a 60s cooldown on attempt 3, preserves count, and locks 15m on attempt 5', () => {
    const store = makeMemoryStore();
    const key = 'email:learner@example.test';
    const t0 = 1_700_000_000_000;

    // Attempts 1 & 2: rejected, no cooldown
    const f1 = recordThrottledFailure(store, key, { nowMs: t0 });
    expect(f1.lockedSeconds).toBe(0);
    expect(f1.attemptsLeft).toBe(4);

    const f2 = recordThrottledFailure(store, key, { nowMs: t0 + 1000 });
    expect(f2.lockedSeconds).toBe(0);
    expect(f2.attemptsLeft).toBe(3);

    // Attempt 3: 60s short cooldown
    const f3 = recordThrottledFailure(store, key, { nowMs: t0 + 2000 });
    expect(f3.isShortCooldown).toBe(true);
    expect(f3.isFullLockout).toBe(false);
    expect(f3.lockedSeconds).toBe(Math.ceil(SHORT_COOLDOWN_MS / 1000));

    // Blocked during cooldown
    expect(getRemainingCooldownSeconds(store, key, t0 + 30_000)).toBeGreaterThan(0);

    // Cooldown ends, count MUST be preserved so tries 4 & 5 escalate
    expect(getRemainingCooldownSeconds(store, key, t0 + 2000 + SHORT_COOLDOWN_MS + 100)).toBe(0);
    expect(store.getLoginFailure(key)?.count).toBe(3);

    // Attempt 4: allowed again, 1 attempt left before full lock
    const f4 = recordThrottledFailure(store, key, { nowMs: t0 + 2000 + SHORT_COOLDOWN_MS + 500 });
    expect(f4.lockedSeconds).toBe(0);
    expect(f4.attemptsLeft).toBe(1);

    // Attempt 5: full 15-minute lockout
    const f5 = recordThrottledFailure(store, key, { nowMs: t0 + 2000 + SHORT_COOLDOWN_MS + 1000 });
    expect(f5.isFullLockout).toBe(true);
    expect(f5.lockedSeconds).toBe(Math.ceil(LOCKOUT_DURATION_MS / 1000));

    // Full lockout expiry clears record cleanly
    expect(
      getRemainingCooldownSeconds(store, key, t0 + 2000 + SHORT_COOLDOWN_MS + 1000 + LOCKOUT_DURATION_MS + 100)
    ).toBe(0);
    expect(store.getLoginFailure(key)).toBeNull();
  });
});
