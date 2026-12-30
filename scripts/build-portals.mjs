import { build } from 'vite';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isBlockedPublicFileName, pruneBlockedFilesFromDir } from './buildSecurityFilter.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function loadEnvFile(filename) {
  const full = path.join(rootDir, filename);
  if (!fs.existsSync(full)) return;
  for (const rawLine of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile('.env.local');

const isStaging =
  process.argv.includes('--stage=staging') || process.env.BUILD_STAGE === 'staging';

const outRoot = path.join(rootDir, isStaging ? 'dist-staging' : 'dist-portals');

const PORTALS = [
  {
    target: 'www',
    prodOrigin: 'https://www.ignitedrivingacademy.com',
    stagingOrigin: 'https://staging.ignitedrivingacademy.com',
    title: 'Ignite Driving Academy – Coventry Driving Lessons',
    description:
      'DVSA APPROVED driving lessons starting in Coventry (CV1–CV6 pick-up only). Client-centered coaching, structured lessons & 14-day refund. Call 0786 66 77 66 7.',
    noindex: false,
  },
  {
    target: 'book',
    prodOrigin: 'https://book.ignitedrivingacademy.com',
    stagingOrigin: 'https://staging-book.ignitedrivingacademy.com',
    title: 'Customer Booking & Learner Portal | Ignite Driving Academy',
    description:
      'Book driving lessons in Coventry CV1–CV6, check live instructor availability, view receipts & manage lessons.',
    noindex: false,
  },
  {
    target: 'staff',
    prodOrigin: 'https://staff.ignitedrivingacademy.com',
    stagingOrigin: 'https://staging-staff.ignitedrivingacademy.com',
    title: 'Staff & Instructor Portal | Ignite Driving Academy',
    description: 'Authenticated instructor teaching portal for Ignite Driving Academy Coventry.',
    noindex: true,
  },
  {
    target: 'diary',
    prodOrigin: 'https://diary.ignitedrivingacademy.com',
    stagingOrigin: 'https://staging-diary.ignitedrivingacademy.com',
    title: 'Instructor Diary | Ignite Driving Academy',
    description: 'Authenticated driving diary for Ignite Driving Academy instructors.',
    noindex: true,
  },
  {
    target: 'operations',
    prodOrigin: 'https://operations.ignitedrivingacademy.com',
    stagingOrigin: 'https://staging-operations.ignitedrivingacademy.com',
    title: 'Operations Desk | Ignite Driving Academy',
    description: 'Authenticated academy operations and dispatch desk.',
    noindex: true,
  },
  {
    target: 'admin',
    prodOrigin: 'https://admin.ignitedrivingacademy.com',
    stagingOrigin: 'https://staging-admin.ignitedrivingacademy.com',
    title: 'Owner Admin & Security Centre | Ignite Driving Academy',
    description: 'Authenticated owner administration, CMS revisions, and security centre.',
    noindex: true,
  },
];

function toCspOrigin(raw, fallback) {
  const val = (raw || '').trim();
  if (!val) return fallback;
  try {
    return new URL(val).origin;
  } catch {
    return val.replace(/\/+$/, '');
  }
}

function buildHtaccess(noindex, portalTarget) {
  const apiOrigin = toCspOrigin(process.env.VITE_API_BASE_URL, 'https://api.ignitedrivingacademy.com');
  const supabaseOrigin = toCspOrigin(process.env.VITE_SUPABASE_URL, 'https://*.supabase.co');
  const connectOrigins = Array.from(
    new Set([
      "'self'",
      apiOrigin,
      supabaseOrigin,
      'https://www.ignitedrivingacademy.com',
      'https://www.google-analytics.com',
      'https://region1.google-analytics.com',
    ])
  ).join(' ');
  const robotsHeader = noindex ? '\n  Header always set X-Robots-Tag "noindex, nofollow"' : '';
  const httpsRedirect = isStaging
    ? ''
    : '\n  RewriteCond %{HTTPS} !=on\n  RewriteCond %{HTTP:X-Forwarded-Proto} !https\n  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]\n';

  return `# Ignite Driving Academy (${isStaging ? 'STAGING' : 'PRODUCTION'} - ${portalTarget})
DirectoryIndex index.html
<IfModule mod_autoindex.c>
  Options -Indexes
</IfModule>

<FilesMatch "(^\.env|\.(bak|backup|old|orig|save|swp|swo|tmp|sql|sqlite|sqlite3|db|db-wal|db-shm|key|pem|p12|pfx|crt|cer|der|log|zip|tar|tgz|gz|rar|7z|md)$|^\.git|^\.htpasswd)">
  Require all denied
</FilesMatch>

<IfModule mod_headers.c>
  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "camera=(), microphone=(self), geolocation=(self), payment=()"${robotsHeader}
  Header always set Content-Security-Policy "default-src 'self'; frame-src 'self' https://maps.google.com https://www.google.com https://www.openstreetmap.org; img-src 'self' https: data: blob:; media-src 'self' https: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; script-src 'self' https://www.googletagmanager.com; connect-src ${connectOrigins};"
  <FilesMatch "\.(html|htm)$">
    Header always set Cache-Control "no-cache, no-store, must-revalidate"
    Header always set Pragma "no-cache"
  </FilesMatch>
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/css application/javascript application/json image/svg+xml
</IfModule>

<IfModule mod_mime.c>
  AddType image/webp .webp
</IfModule>

<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType text/html "access plus 0 seconds"
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType text/css "access plus 1 year"
  ExpiresByType image/webp "access plus 6 months"
  ExpiresByType image/png "access plus 6 months"
  ExpiresByType image/jpeg "access plus 6 months"
  ExpiresByType image/gif "access plus 6 months"
</IfModule>

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /${httpsRedirect}
  # Block hidden files/folders (except .well-known for SSL verification)
  RewriteRule (^|/)\.(?!well-known(/|$)) - [F,L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>
`;
}

function getDirStats(dir) {
  let totalBytes = 0;
  let assetCount = 0;
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const st = fs.statSync(full);
        totalBytes += st.size;
        if (full.endsWith('.js') || full.endsWith('.css')) {
          assetCount += 1;
        }
      }
    }
  }
  walk(dir);
  return { totalBytes, assetCount };
}

function hasImageMagick() {
  try {
    execFileSync('convert', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function collectSourceText(baseDir) {
  const chunks = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', 'dist', 'dist-portals', 'dist-staging', '.git'].includes(entry.name)) {
          continue;
        }
        walk(full);
      } else if (/\.(ts|tsx|js|jsx|mjs|cjs|html|css|json|xml|txt|md)$/i.test(entry.name)) {
        chunks.push(fs.readFileSync(full, 'utf8'));
      }
    }
  }
  walk(path.join(baseDir, 'src'));
  walk(path.join(baseDir, 'server'));
  for (const single of [
    'server.ts',
    'index.html',
    'metadata.json',
    'public/sw-notifications.js',
    'public/sitemap.xml',
    'public/llms.txt',
    'public/llms-full.txt',
    'public/ai-info.json',
    'public/robots.txt',
  ]) {
    const p = path.join(baseDir, single);
    if (fs.existsSync(p)) chunks.push(fs.readFileSync(p, 'utf8'));
  }
  return chunks.join('\n');
}

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

/**
 * Prepares pruned & compressed copies of referenced assets from `public/assets/`
 * and `src/assets/` once per build run (leaving source files untouched).
 */
function prepareOptimizedAssets() {
  const useConvert = hasImageMagick();
  const haystack = collectSourceText(rootDir);
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ignite-portal-assets-'));
  const pubCache = path.join(cacheDir, 'public-assets');
  const srcCache = path.join(cacheDir, 'src-assets');
  fs.mkdirSync(pubCache, { recursive: true });
  fs.mkdirSync(srcCache, { recursive: true });

  const renameMap = new Map();
  let keptCount = 0;
  let prunedCount = 0;
  let origBytes = 0;
  let optBytes = 0;

  const LOGO_FILES = new Set(['image_b6552a91.png', 'image_ac18af03.png']);
  const HERO_FILES = new Set(['hero_front_banner_high_pass.jpg']);

  function processTree(srcRoot, destRoot, urlPrefix) {
    for (const srcFile of walkFiles(srcRoot)) {
      const rel = path.relative(srcRoot, srcFile);
      const base = path.basename(srcFile);
      if (isBlockedPublicFileName(base) || !haystack.includes(base)) {
        prunedCount += 1;
        continue;
      }

      keptCount += 1;
      const srcSize = fs.statSync(srcFile).size;
      origBytes += srcSize;

      const ext = path.extname(base).toLowerCase();
      let destRel = rel;
      let destFile = path.join(destRoot, destRel);
      fs.mkdirSync(path.dirname(destFile), { recursive: true });

      const relUrl = `${urlPrefix}/${rel.split(path.sep).join('/')}`;

      if (useConvert && ext === '.png' && urlPrefix === '/assets' && rel.startsWith('aistudio' + path.sep)) {
        const webpRel = rel.slice(0, -ext.length) + '.webp';
        const webpFile = path.join(destRoot, webpRel);
        const maxDim = LOGO_FILES.has(base) ? '960x960>' : '720x720>';
        const quality = LOGO_FILES.has(base) ? '84' : '76';
        try {
          execFileSync('convert', [srcFile, '-strip', '-resize', maxDim, '-quality', quality, webpFile], {
            stdio: 'ignore',
          });
          if (fs.existsSync(webpFile) && fs.statSync(webpFile).size < srcSize) {
            destRel = webpRel;
            destFile = webpFile;
            renameMap.set(relUrl, `${urlPrefix}/${webpRel.split(path.sep).join('/')}`);
          } else {
            if (fs.existsSync(webpFile)) fs.rmSync(webpFile);
            fs.copyFileSync(srcFile, destFile);
          }
        } catch {
          fs.copyFileSync(srcFile, destFile);
        }
      } else if (useConvert && (ext === '.jpg' || ext === '.jpeg')) {
        const maxDim = HERO_FILES.has(base) ? '1376x1376>' : '1200x1200>';
        const quality = HERO_FILES.has(base) ? '80' : '76';
        try {
          execFileSync(
            'convert',
            [srcFile, '-strip', '-interlace', 'Plane', '-resize', maxDim, '-quality', quality, destFile],
            { stdio: 'ignore' }
          );
          if (!fs.existsSync(destFile) || fs.statSync(destFile).size >= srcSize) {
            fs.copyFileSync(srcFile, destFile);
          }
        } catch {
          fs.copyFileSync(srcFile, destFile);
        }
      } else {
        fs.copyFileSync(srcFile, destFile);
      }

      optBytes += fs.statSync(destFile).size;
    }
  }

  processTree(path.join(rootDir, 'public', 'assets'), pubCache, '/assets');
  processTree(path.join(rootDir, 'src', 'assets'), srcCache, '/src/assets');

  console.log(
    `[build-portals] Assets optimized (ImageMagick=${useConvert ? 'on' : 'off'}): kept ${keptCount}, pruned ${prunedCount} unused, ${(origBytes / 1024 / 1024).toFixed(1)} MB -> ${(optBytes / 1024 / 1024).toFixed(1)} MB per portal (${renameMap.size} PNGs -> WebP).`
  );

  return { cacheDir, pubCache, srcCache, renameMap };
}

function rewriteAssetRefs(outDir, renameMap) {
  if (renameMap.size === 0) return;
  const targets = [
    path.join(outDir, 'index.html'),
    ...walkFiles(path.join(outDir, 'assets')).filter((f) => /\.(js|css)$/i.test(f)),
  ].filter((f) => fs.existsSync(f));

  for (const file of targets) {
    let text = fs.readFileSync(file, 'utf8');
    let changed = false;
    for (const [oldRef, newRef] of renameMap.entries()) {
      if (text.includes(oldRef)) {
        text = text.split(oldRef).join(newRef);
        changed = true;
      }
    }
    if (changed) {
      fs.writeFileSync(file, text, 'utf8');
    }
  }
}

async function run() {
  if (fs.existsSync(outRoot)) {
    fs.rmSync(outRoot, { recursive: true, force: true });
  }
  fs.mkdirSync(outRoot, { recursive: true });

  const optimized = prepareOptimizedAssets();
  const manifestEntries = [];

  try {
    for (const portal of PORTALS) {
      const outDir = path.join(outRoot, portal.target);
      const origin = isStaging ? portal.stagingOrigin : portal.prodOrigin;
      const effectiveNoindex = isStaging ? true : portal.noindex;
      const effectiveTitle = isStaging ? `[STAGING] ${portal.title}` : portal.title;

      process.env.VITE_PORTAL_TARGET = portal.target;
      process.env.VITE_BASE_PATH = isStaging ? './' : '/';

      const folderName = isStaging ? 'dist-staging' : 'dist-portals';
      console.log(`\n[build-portals] Building "${portal.target}" (${isStaging ? 'STAGING' : 'PRODUCTION'}) -> ${folderName}/${portal.target}`);
      await build({
        root: rootDir,
        configFile: path.join(rootDir, 'vite.config.ts'),
        build: {
          outDir,
          emptyOutDir: true,
        },
        logLevel: 'warn',
      });

      // Replace unoptimized public/assets copies (keep Vite's JS/CSS bundles intact in outDir/assets/)
      const outAistudio = path.join(outDir, 'assets', 'aistudio');
      if (fs.existsSync(outAistudio)) {
        fs.rmSync(outAistudio, { recursive: true, force: true });
      }
      for (const pubRootFile of ['coventry-dvsa-test-centre.jpg', 'hot-offers-fire.gif']) {
        const candidate = path.join(outDir, 'assets', pubRootFile);
        if (fs.existsSync(candidate)) fs.rmSync(candidate);
      }
      fs.cpSync(optimized.pubCache, path.join(outDir, 'assets'), { recursive: true, force: true });
      fs.cpSync(optimized.srcCache, path.join(outDir, 'src', 'assets'), { recursive: true, force: true });

      const htmlPath = path.join(outDir, 'index.html');
      if (fs.existsSync(htmlPath)) {
        let html = fs.readFileSync(htmlPath, 'utf8');
        html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${effectiveTitle}</title>`);
        html = html.replace(
          /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/>/i,
          `<meta name="description" content="${portal.description}" />`
        );
        html = html.replace(
          /<meta\s+property="og:title"\s+content="[\s\S]*?"\s*\/>/i,
          `<meta property="og:title" content="${effectiveTitle}" />`
        );
        html = html.replace(
          /<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/>/i,
          `<meta property="og:description" content="${portal.description}" />`
        );
        html = html.replace(
          /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/i,
          `<meta property="og:url" content="${origin}/" />`
        );
        html = html.replace(
          /<meta\s+name="twitter:title"\s+content="[\s\S]*?"\s*\/>/i,
          `<meta name="twitter:title" content="${effectiveTitle}" />`
        );
        html = html.replace(
          /<meta\s+name="twitter:description"\s+content="[\s\S]*?"\s*\/>/i,
          `<meta name="twitter:description" content="${portal.description}" />`
        );
        html = html.replace(
          /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/i,
          `<link rel="canonical" href="${origin}/" />`
        );
        html = html.replace(
          /<meta\s+name="robots"\s+content="[^"]*"\s*\/>/i,
          effectiveNoindex
            ? '<meta name="robots" content="noindex, nofollow" />'
            : '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />'
        );
        fs.writeFileSync(htmlPath, html, 'utf8');
      }

      rewriteAssetRefs(outDir, optimized.renameMap);

      if (portal.target !== 'www' || isStaging) {
        for (const publicFile of ['sitemap.xml', 'llms.txt', 'llms-full.txt', 'ai-info.json']) {
          const candidate = path.join(outDir, publicFile);
          if (fs.existsSync(candidate)) fs.rmSync(candidate);
        }
        if (effectiveNoindex) {
          fs.writeFileSync(path.join(outDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n', 'utf8');
        }
      }

      fs.writeFileSync(path.join(outDir, '.htaccess'), buildHtaccess(effectiveNoindex, portal.target), 'utf8');
      pruneBlockedFilesFromDir(outDir);

      const stats = getDirStats(outDir);
      console.log(`[build-portals]   -> ${folderName}/${portal.target}: ${(stats.totalBytes / 1024 / 1024).toFixed(2)} MB`);
      manifestEntries.push({
        target: portal.target,
        stage: isStaging ? 'staging' : 'production',
        origin,
        prodOrigin: portal.prodOrigin,
        noindex: effectiveNoindex,
        hasHtaccess: fs.existsSync(path.join(outDir, '.htaccess')),
        hasIndexHtml: fs.existsSync(htmlPath),
        assetBundles: stats.assetCount,
        totalBytes: stats.totalBytes,
        builtAt: new Date().toISOString(),
      });
    }

    fs.writeFileSync(
      path.join(outRoot, 'manifest.json'),
      JSON.stringify(
        {
          stage: isStaging ? 'staging' : 'production',
          generatedAt: new Date().toISOString(),
          portals: manifestEntries,
        },
        null,
        2
      ),
      'utf8'
    );

    console.log(
      `\n[build-portals] All 6 ${isStaging ? 'STAGING' : 'PRODUCTION'} subdomain bundles built cleanly in ${isStaging ? 'dist-staging' : 'dist-portals'}/.`
    );
  } finally {
    fs.rmSync(optimized.cacheDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('[build-portals] Build failed:', err);
  process.exit(1);
});
