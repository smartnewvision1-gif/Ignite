import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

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

function buildHtaccess(noindex, portalTarget) {
  const apiOrigin = (process.env.VITE_API_BASE_URL || 'https://api.ignitedrivingacademy.com').trim();
  const supabaseOrigin = (process.env.VITE_SUPABASE_URL || 'https://*.supabase.co').trim();
  const robotsHeader = noindex ? '\n  Header always set X-Robots-Tag "noindex, nofollow"' : '';
  const httpsRedirect = isStaging
    ? ''
    : '\n  RewriteCond %{HTTPS} !=on\n  RewriteCond %{HTTP:X-Forwarded-Proto} !https\n  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]\n';

  return `# Ignite Driving Academy (${isStaging ? 'STAGING' : 'PRODUCTION'} - ${portalTarget})
DirectoryIndex index.html
<IfModule mod_autoindex.c>
  Options -Indexes
</IfModule>

<IfModule mod_headers.c>
  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "camera=(), microphone=(self), geolocation=(self), payment=()"${robotsHeader}
  Header always set Content-Security-Policy "default-src 'self'; frame-src 'self' https://maps.google.com https://www.google.com https://www.openstreetmap.org; img-src 'self' https: data: blob:; media-src 'self' https: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; script-src 'self' https://www.googletagmanager.com; connect-src 'self' ${apiOrigin} ${supabaseOrigin} https://www.ignitedrivingacademy.com https://www.google-analytics.com https://region1.google-analytics.com;"
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/css application/javascript application/json image/svg+xml
</IfModule>

<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType text/html "access plus 0 seconds"
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType text/css "access plus 1 year"
  ExpiresByType image/png "access plus 6 months"
  ExpiresByType image/jpeg "access plus 6 months"
  ExpiresByType image/gif "access plus 6 months"
</IfModule>

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /${httpsRedirect}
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

async function run() {
  if (fs.existsSync(outRoot)) {
    fs.rmSync(outRoot, { recursive: true, force: true });
  }
  fs.mkdirSync(outRoot, { recursive: true });

  const srcAssets = path.join(rootDir, 'src', 'assets');
  const manifestEntries = [];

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

    if (fs.existsSync(srcAssets)) {
      fs.cpSync(srcAssets, path.join(outDir, 'src', 'assets'), { recursive: true, force: true });
    }

    const htmlPath = path.join(outDir, 'index.html');
    if (fs.existsSync(htmlPath)) {
      let html = fs.readFileSync(htmlPath, 'utf8');
      html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${effectiveTitle}</title>`);
      html = html.replace(
        /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/>/i,
        `<meta name="description" content="${portal.description}" />`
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

    const stats = getDirStats(outDir);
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
}

run().catch((err) => {
  console.error('[build-portals] Build failed:', err);
  process.exit(1);
});
