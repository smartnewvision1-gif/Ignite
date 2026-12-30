import fs from 'node:fs';
import path from 'node:path';

/**
 * Filenames that must never be shipped inside public build outputs
 * (`dist/`, `dist-portals/<portal>/`, `dist-staging/<portal>/`).
 *
 * Keeps intentional site files (`index.html`, `robots.txt`, `sitemap.xml`,
 * `llms.txt`, `llms-full.txt`, `ai-info.json`, `sw-notifications.js`,
 * `.htaccess`, and bundled images/media/JS/CSS) untouched.
 */
const BLOCKED_BASENAME_RE =
  /^(?:\.env(?:\..+)?|\.git(?:ignore|attributes|modules|config)?|\.htpasswd|\.npmrc|\.yarnrc(?:\.yml)?|id_rsa(?:\.pub)?|id_ed25519(?:\.pub)?)$/i;

const BLOCKED_EXT_RE =
  /\.(?:bak|backup|old|orig|save|swp|swo|tmp|sql|sqlite|sqlite3|db|db-wal|db-shm|key|pem|p12|pfx|crt|cer|der|log|zip|tar|tgz|gz|rar|7z|md)$/i;

const ALLOWED_DOTFILES = new Set(['.htaccess']);

export function isBlockedPublicFileName(fileName) {
  const base = path.basename(String(fileName || ''));
  if (!base) return false;
  if (ALLOWED_DOTFILES.has(base.toLowerCase())) return false;
  if (BLOCKED_BASENAME_RE.test(base)) return true;
  if (BLOCKED_EXT_RE.test(base)) return true;
  // Block any other hidden dotfile accidentally placed in public/
  if (base.startsWith('.')) return true;
  return false;
}

/**
 * Checks an incoming URL pathname for private/backup/secret file probes.
 * Allows `/.well-known/*` for TLS/SSL validation while blocking other dotfiles.
 */
export function isBlockedPublicRequestPath(rawPathname) {
  let decoded = String(rawPathname || '');
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return true;
  }
  const normalized = decoded.replace(/\\/g, '/');
  if (normalized.includes('\0')) return true;
  const segments = normalized.split('/').filter(Boolean);
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (seg === '.' || seg === '..') return true;
    if (i === 0 && seg === '.well-known') return false;
    if (seg.startsWith('.')) return true;
    if (i === segments.length - 1 && isBlockedPublicFileName(seg)) return true;
  }
  return false;
}

/**
 * Removes any blocked private, backup, database, key, archive, log, or
 * dotfile accidentally copied into a compiled web output directory.
 */
export function pruneBlockedFilesFromDir(rootDir) {
  const removed = [];
  if (!rootDir || !fs.existsSync(rootDir)) return removed;

  function walk(currentDir) {
    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        // Never ship hidden directories (e.g. .git) inside web output
        if (entry.name.startsWith('.') && entry.name !== '.well-known') {
          fs.rmSync(fullPath, { recursive: true, force: true });
          removed.push(path.relative(rootDir, fullPath));
          continue;
        }
        walk(fullPath);
      } else if (isBlockedPublicFileName(entry.name)) {
        fs.rmSync(fullPath, { force: true });
        removed.push(path.relative(rootDir, fullPath));
      }
    }
  }

  walk(rootDir);
  return removed;
}
