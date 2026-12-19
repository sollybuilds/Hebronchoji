import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv, Plugin } from 'vite';

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeOriginUrl(rawWebsite: string): string {
  const clean = rawWebsite.trim();
  if (!clean) return 'https://example.com';
  if (/^https?:\/\//i.test(clean)) return clean.replace(/\/+$/, '');
  return `https://${clean.replace(/\/+$/, '')}`;
}

function createWhiteLabelPlugin(env: Record<string, string>): Plugin {
  const customSchoolName = (env.VITE_SCHOOL_NAME || '').trim();
  const customShortName = (env.VITE_SCHOOL_SHORT_NAME || '').trim();
  const customMotto = (env.VITE_SCHOOL_MOTTO || '').trim();
  const customAddress = (env.VITE_SCHOOL_ADDRESS || '').trim();
  const customCityState = (env.VITE_SCHOOL_CITY_STATE || '').trim();
  const customCountry = (env.VITE_SCHOOL_COUNTRY || '').trim();
  const customPhone = (env.VITE_SCHOOL_PHONE || '').trim();
  const customLogo = (env.VITE_SCHOOL_LOGO_URL || '').trim();
  const customPrimary = (env.VITE_SCHOOL_PRIMARY_COLOR || '').trim();
  const customWebsite = (env.VITE_SCHOOL_WEBSITE || '').trim();

  const hasCustomSchool = Boolean(
    customSchoolName ||
      customShortName ||
      customMotto ||
      customWebsite ||
      customPrimary ||
      customLogo
  );

  const schoolName = customSchoolName || 'Hebron Choji Comprehensive School';
  const shortName = customShortName || schoolName;
  const motto = customMotto || (hasCustomSchool ? 'Excellence, Integrity & Knowledge' : 'Knowledge is Power');
  const cityState = customCityState || (hasCustomSchool ? '' : 'Nigeria');
  const address = customAddress || (hasCustomSchool ? '' : '');
  const country = customCountry || 'NG';
  const phone = customPhone || (hasCustomSchool ? '' : '');
  const primaryColor = /^#[0-9a-fA-F]{6}$/.test(customPrimary) ? customPrimary : '#7a2f4a';
  const origin = normalizeOriginUrl(customWebsite || 'https://example.com');
  const logoPath = customLogo || '/school-logo.png';
  const absoluteLogo = /^https?:\/\//i.test(logoPath)
    ? logoPath
    : `${origin}${logoPath.startsWith('/') ? logoPath : `/${logoPath}`}`;

  let resolvedOutDir = path.resolve(__dirname, 'dist');

  return {
    name: '11edu-white-label-branding',
    configResolved(config) {
      resolvedOutDir = path.resolve(config.root, config.build.outDir || 'dist');
    },
    transformIndexHtml(html) {
      if (!hasCustomSchool) return html;

      const fullTitle = `${schoolName}${cityState ? `, ${cityState}` : ''} | Official School Portal`;
      const description = `${schoolName}${cityState ? `, ${cityState}` : ''} — Student result portal, continuous assessment, and academic management. ${motto}.`;
      const keywords = `${schoolName}, ${shortName}, ${cityState}, student result portal, school management system, check school results`;
      const jsonLd = JSON.stringify(
        {
          '@context': 'https://schema.org',
          '@type': 'EducationalOrganization',
          name: schoolName,
          alternateName: [shortName, schoolName],
          url: origin,
          logo: absoluteLogo,
          image: absoluteLogo,
          description,
          slogan: motto,
          address: {
            '@type': 'PostalAddress',
            streetAddress: address,
            addressLocality: cityState,
            addressCountry: country
          },
          telephone: phone
        },
        null,
        2
      );

      let out = html;
      out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(fullTitle)}</title>`);
      out = out.replace(
        /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="description" content="${escapeHtmlAttr(description)}" />`
      );
      out = out.replace(
        /<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="keywords" content="${escapeHtmlAttr(keywords)}" />`
      );
      out = out.replace(
        /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
        `<link rel="canonical" href="${escapeHtmlAttr(origin)}/" />`
      );
      out = out.replace(
        /<meta\s+name="theme-color"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="theme-color" content="${escapeHtmlAttr(primaryColor)}" />`
      );
      out = out.replace(
        /<meta\s+name="apple-mobile-web-app-title"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="apple-mobile-web-app-title" content="${escapeHtmlAttr(shortName)}" />`
      );
      out = out.replace(
        /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:title" content="${escapeHtmlAttr(fullTitle)}" />`
      );
      out = out.replace(
        /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`
      );
      out = out.replace(
        /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:url" content="${escapeHtmlAttr(origin)}/" />`
      );
      out = out.replace(
        /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:image" content="${escapeHtmlAttr(absoluteLogo)}" />`
      );
      out = out.replace(
        /<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:site_name" content="${escapeHtmlAttr(schoolName)}" />`
      );
      out = out.replace(
        /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="twitter:title" content="${escapeHtmlAttr(fullTitle)}" />`
      );
      out = out.replace(
        /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`
      );
      out = out.replace(
        /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="twitter:image" content="${escapeHtmlAttr(absoluteLogo)}" />`
      );
      out = out.replace(
        /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
        `<script type="application/ld+json">\n${jsonLd}\n    </script>`
      );

      if (customLogo) {
        out = out.replace(
          /<link\s+rel="icon"\s+type="image\/png"\s+href="\/school-logo\.png[^"]*"\s*\/?>/i,
          `<link rel="icon" type="image/png" href="${escapeHtmlAttr(logoPath)}" />`
        );
      }

      return out;
    },
    closeBundle() {
      if (!hasCustomSchool || !fs.existsSync(resolvedOutDir)) return;

      const manifestObj = {
        id: '/school-portal-v1',
        name: `${schoolName} Portal`,
        short_name: shortName,
        description: `${schoolName} — Continuous Assessment, Student Result Portal and Comprehensive School Management System. Motto: ${motto}.`,
        start_url: '/?source=pwa',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#ffffff',
        theme_color: primaryColor,
        categories: ['education', 'productivity'],
        icons: [
          ...(customLogo
            ? [
                {
                  src: logoPath,
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'any'
                }
              ]
            : []),
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      };

      const manifestJson = `${JSON.stringify(manifestObj, null, 2)}\n`;
      for (const fileName of ['manifest.json', 'site.webmanifest']) {
        const target = path.join(resolvedOutDir, fileName);
        try {
          fs.writeFileSync(target, manifestJson, 'utf-8');
        } catch {}
      }

      try {
        fs.writeFileSync(
          path.join(resolvedOutDir, 'robots.txt'),
          `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
          'utf-8'
        );
      } catch {}

      try {
        const today = new Date().toISOString().slice(0, 10);
        fs.writeFileSync(
          path.join(resolvedOutDir, 'sitemap.xml'),
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${escapeHtmlAttr(origin)}/</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`,
          'utf-8'
        );
      } catch {}
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  const supabaseUrl =
    env.VITE_SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    env.SUPABASE_URL ||
    '';

  const supabaseAnonKey =
    env.VITE_SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_KEY ||
    env.SUPABASE_KEY ||
    '';

  const define: Record<string, string> = {};
  if (supabaseUrl) {
    define['import.meta.env.VITE_SUPABASE_URL'] = JSON.stringify(supabaseUrl);
  }
  if (supabaseAnonKey) {
    define['import.meta.env.VITE_SUPABASE_ANON_KEY'] = JSON.stringify(supabaseAnonKey);
  }

  return {
    define,
    plugins: [react(), tailwindcss(), createWhiteLabelPlugin(env)],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
        react: path.resolve(__dirname, 'node_modules/react'),
        'react-dom': path.resolve(__dirname, 'node_modules/react-dom')
      }
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify - file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {}
    }
  };
});
