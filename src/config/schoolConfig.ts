/**
 * ============================================================================
 * 11 EDU — WHITE-LABEL CENTRAL SCHOOL CONFIGURATION
 * ============================================================================
 *
 * Single source of truth for customizing this school management system,
 * student result portal, continuous assessment engine, official report cards,
 * stamps, and school website for any independent school deployment.
 *
 * HOW TO DEPLOY A NEW SCHOOL WITHOUT EDITING COMPONENTS:
 * ----------------------------------------------------------------------------
 * 1. Set `VITE_SCHOOL_*` environment variables in Vercel (or `.env`), OR
 * 2. Customize settings live via Admin Dashboard -> School Settings
 *    (saved persistently to the school's dedicated Supabase database), OR
 * 3. Update `DEFAULT_SCHOOL_CONFIG` below (Hebron Choji Comprehensive School is
 *    preserved as the default configuration).
 */

import { safeStorage } from '../utils/safeStorage';

export interface SchoolTemplateConfig {
  /** Unique tenant/school identifier slug (e.g. "comprehensive", "st-benedict") */
  schoolId: string;
  /** Full official legal/institution name for headers, certificates, report cards */
  schoolName: string;
  /** Short or everyday name used in mobile navigation and tight UI spaces */
  shortName: string;
  /** Acronym / initials for badges and icons (e.g. "DGS", "SBIA") */
  acronym: string;
  /** Primary institutional motto */
  motto: string;
  /** Sub-motto or core pillars displayed on stamps and banners */
  subMotto: string;
  /** Path or URL to official school crest/logo (e.g. "/school-logo.png" or web link) */
  logoUrl: string;
  /** Optional secondary crest or icon used inside stamps */
  stampLogoUrl?: string;
  /** Top curved arc text on official rubber stamp (defaults to uppercase school name) */
  stampTopText: string;
  /** Bottom curved arc text on official rubber stamp (e.g. "OFFICIAL SEAL • APPROVED") */
  stampBottomText: string;
  /** Primary brand hex colour (used for headers, borders, stamps, report cards) */
  primaryColor: string;
  /** Dark/secondary brand hex colour (used for hero backgrounds & dark navbars) */
  secondaryColor: string;
  /** Accent/highlight brand hex colour (used for buttons, badges, seals) */
  accentColor: string;
  /** Custom domain or 11 EDU subdomain (e.g. "portal.schoolname.com" or "schoolname.11edu.com") */
  websiteUrl: string;
  /** Student ID prefix for Primary/Nursery/KG pupils (defaults to "DNPS") */
  studentIdPrefixPrimary?: string;
  /** Student ID prefix for Secondary students (defaults to "DSS") */
  studentIdPrefixSecondary?: string;
  /** Campus physical street address */
  campusAddress: string;
  /** Campus city, state, and province */
  cityState: string;
  /** Country */
  country: string;
  /** Primary administrative phone number */
  phonePrimary: string;
  /** Secondary hotline / customer service phone number */
  phoneSecondary: string;
  /** Official administrative email address */
  emailContact: string;
  /** WhatsApp enquiry number for instant chat links (international format or local) */
  whatsAppNumber: string;
  /** Administrative office enquiry hours */
  visitingHours: string;
  /** Live admissions status announcement badge */
  admissionStatus: string;
  /** Name of Head Teacher, Principal, or Academic Director */
  principalName: string;
  /** Title of Head Teacher or Principal */
  principalTitle: string;
  /** Portal header title */
  portalTitle: string;
  /** Homepage welcome banner headline */
  welcomeHeadline: string;
  /** Homepage welcome banner subheadline */
  welcomeSubheadline: string;
  /** Comprehensive about section narrative */
  aboutText: string;
}

/**
 * DEFAULT TEMPLATE PRESET
 * Hebron Choji Comprehensive School' existing identity is preserved as the default.
 */
export const DEFAULT_SCHOOL_CONFIG: SchoolTemplateConfig = {
  schoolId: 'hebron-choji-comprehensive',
  schoolName: 'Hebron Choji Comprehensive School',
  shortName: 'Hebron Choji Comprehensive School',
  acronym: 'HCCS',
  motto: 'Knowledge is Power',
  subMotto: 'Knowledge is Power',
  logoUrl: '/school-logo.png',
  stampLogoUrl: '/school-logo.png',
  stampTopText: 'HEBRON CHOJI COMPREHENSIVE SCHOOL',
  stampBottomText: 'OFFICIAL SEAL • KNOWLEDGE IS POWER',
  primaryColor: '#5e2b43',
  secondaryColor: '#140b10',
  accentColor: '#a8738a',
  websiteUrl: '',
  studentIdPrefixPrimary: 'HCCS',
  studentIdPrefixSecondary: 'HCCS',
  campusAddress: 'Chungben Nyango Gyel',
  cityState: '',
  country: 'Nigeria',
  phonePrimary: '0703 005 9800',
  phoneSecondary: '',
  emailContact: '',
  whatsAppNumber: '0703 005 9800',
  visitingHours: 'Monday – Friday: 7:30 AM – 4:30 PM (Administrative Enquiries)',
  admissionStatus: 'Admissions Ongoing for Current Academic Session',
  principalName: 'The Principal',
  principalTitle: 'Principal / Administrator',
  portalTitle: 'Hebron Choji Comprehensive School Academic Portal',
  welcomeHeadline: 'Welcome to Hebron Choji Comprehensive School',
  welcomeSubheadline:
    'Knowledge is Power: nurturing young minds through quality early learning, good character, and excellence.',
  aboutText:
    'Hebron Choji Comprehensive School is dedicated to giving every child a strong start with quality nursery and early-years education, moral discipline, and a love of learning.'
};

const LEGACY_SCHOOL_NAMES = new Set([
  'comprehensive nursery school',
  'hebron choji comprehensive high school'
]);

function normalizeSchoolIdentity(config: SchoolTemplateConfig): SchoolTemplateConfig {
  const normalizeName = (value: string) =>
    LEGACY_SCHOOL_NAMES.has(value.trim().toLowerCase()) ? DEFAULT_SCHOOL_CONFIG.schoolName : value;

  const normalizeWelcomeHeadline = (value: string) => {
    const match = value.trim().match(/^Welcome to (.+)$/i);
    if (!match || !LEGACY_SCHOOL_NAMES.has(match[1].trim().toLowerCase())) return value;
    return DEFAULT_SCHOOL_CONFIG.welcomeHeadline;
  };

  return {
    ...config,
    schoolName: normalizeName(config.schoolName),
    shortName: normalizeName(config.shortName),
    portalTitle: normalizeName(config.portalTitle.replace(/ Academic Portal$/i, '')) === DEFAULT_SCHOOL_CONFIG.schoolName
      ? DEFAULT_SCHOOL_CONFIG.portalTitle
      : config.portalTitle,
    stampTopText: normalizeName(config.stampTopText).toUpperCase(),
    welcomeHeadline: normalizeWelcomeHeadline(config.welcomeHeadline)
  };
}

export const BRANDING_STORAGE_KEY = 'school_branding_config';
export const WEBSITE_CONFIG_CACHE_KEY = 'school_portal_website_cache';
export const LEGACY_WEBSITE_CACHE_KEY = 'school_website_config_cache';

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function sanitizeHexColor(value: string | undefined, fallback: string): string {
  const v = String(value || '').trim();
  return HEX_COLOR_RE.test(v) ? v : fallback;
}

export function lightenHex(hex: string, amount = 0.08): string {
  const clean = sanitizeHexColor(hex, '#5e2b43').slice(1);
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  const r = Math.min(255, Math.round(((num >> 16) & 255) + 255 * amount));
  const g = Math.min(255, Math.round(((num >> 8) & 255) + 255 * amount));
  const b = Math.min(255, Math.round((num & 255) + 255 * amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/**
 * Extracts active custom domain or 11 EDU subdomain metadata from window.location.
 */
export function getDomainDeploymentContext(): {
  hostname: string;
  origin: string;
  is11EduSubdomain: boolean;
  subdomainSlug: string | null;
} {
  if (typeof window === 'undefined') {
    return {
      hostname: '',
      origin: '',
      is11EduSubdomain: false,
      subdomainSlug: null
    };
  }
  const hostname = (window.location.hostname || '').toLowerCase();
  const origin = window.location.origin || '';
  const match11Edu = hostname.match(/^([a-z0-9-]+)\.11edu\.com$/i);
  return {
    hostname,
    origin,
    is11EduSubdomain: Boolean(match11Edu && match11Edu[1] !== 'www'),
    subdomainSlug: match11Edu && match11Edu[1] !== 'www' ? match11Edu[1] : null
  };
}

/**
 * Reads build/runtime VITE_SCHOOL_* environment variable overrides.
 */
export function getEnvSchoolOverrides(): Partial<SchoolTemplateConfig> {
  const envOverrides: Partial<SchoolTemplateConfig> = {};
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    if (!metaEnv) return envOverrides;

    const str = (key: string) => {
      const val = metaEnv[key];
      return val !== undefined && String(val).trim() !== '' ? String(val).trim() : undefined;
    };

    if (str('VITE_SCHOOL_ID')) envOverrides.schoolId = str('VITE_SCHOOL_ID');
    if (str('VITE_SCHOOL_NAME')) envOverrides.schoolName = str('VITE_SCHOOL_NAME');
    if (str('VITE_SCHOOL_SHORT_NAME')) envOverrides.shortName = str('VITE_SCHOOL_SHORT_NAME');
    if (str('VITE_SCHOOL_ACRONYM')) envOverrides.acronym = str('VITE_SCHOOL_ACRONYM');
    if (str('VITE_SCHOOL_MOTTO')) envOverrides.motto = str('VITE_SCHOOL_MOTTO');
    if (str('VITE_SCHOOL_SUB_MOTTO')) envOverrides.subMotto = str('VITE_SCHOOL_SUB_MOTTO');
    if (str('VITE_SCHOOL_LOGO_URL')) envOverrides.logoUrl = str('VITE_SCHOOL_LOGO_URL');
    if (str('VITE_SCHOOL_STAMP_LOGO_URL')) envOverrides.stampLogoUrl = str('VITE_SCHOOL_STAMP_LOGO_URL');
    if (str('VITE_SCHOOL_STAMP_TOP')) envOverrides.stampTopText = str('VITE_SCHOOL_STAMP_TOP');
    if (str('VITE_SCHOOL_STAMP_BOTTOM')) envOverrides.stampBottomText = str('VITE_SCHOOL_STAMP_BOTTOM');
    if (str('VITE_SCHOOL_PRIMARY_COLOR')) {
      envOverrides.primaryColor = sanitizeHexColor(str('VITE_SCHOOL_PRIMARY_COLOR'), DEFAULT_SCHOOL_CONFIG.primaryColor);
    }
    if (str('VITE_SCHOOL_SECONDARY_COLOR')) {
      envOverrides.secondaryColor = sanitizeHexColor(str('VITE_SCHOOL_SECONDARY_COLOR'), DEFAULT_SCHOOL_CONFIG.secondaryColor);
    }
    if (str('VITE_SCHOOL_ACCENT_COLOR')) {
      envOverrides.accentColor = sanitizeHexColor(str('VITE_SCHOOL_ACCENT_COLOR'), DEFAULT_SCHOOL_CONFIG.accentColor);
    }
    if (str('VITE_SCHOOL_WEBSITE')) envOverrides.websiteUrl = str('VITE_SCHOOL_WEBSITE');
    if (str('VITE_SCHOOL_STUDENT_ID_PREFIX')) {
      envOverrides.studentIdPrefixPrimary = str('VITE_SCHOOL_STUDENT_ID_PREFIX')?.toUpperCase();
    }
    if (str('VITE_SCHOOL_SECONDARY_ID_PREFIX')) {
      envOverrides.studentIdPrefixSecondary = str('VITE_SCHOOL_SECONDARY_ID_PREFIX')?.toUpperCase();
    }
    if (str('VITE_SCHOOL_PHONE')) envOverrides.phonePrimary = str('VITE_SCHOOL_PHONE');
    if (str('VITE_SCHOOL_PHONE_SEC')) envOverrides.phoneSecondary = str('VITE_SCHOOL_PHONE_SEC');
    if (str('VITE_SCHOOL_WHATSAPP')) envOverrides.whatsAppNumber = str('VITE_SCHOOL_WHATSAPP');
    if (str('VITE_SCHOOL_ADDRESS')) envOverrides.campusAddress = str('VITE_SCHOOL_ADDRESS');
    if (str('VITE_SCHOOL_CITY_STATE')) envOverrides.cityState = str('VITE_SCHOOL_CITY_STATE');
    if (str('VITE_SCHOOL_COUNTRY')) envOverrides.country = str('VITE_SCHOOL_COUNTRY');
    if (str('VITE_SCHOOL_EMAIL')) envOverrides.emailContact = str('VITE_SCHOOL_EMAIL');
    if (str('VITE_SCHOOL_PRINCIPAL')) envOverrides.principalName = str('VITE_SCHOOL_PRINCIPAL');
    if (str('VITE_SCHOOL_PRINCIPAL_TITLE')) envOverrides.principalTitle = str('VITE_SCHOOL_PRINCIPAL_TITLE');
    if (str('VITE_SCHOOL_PORTAL_TITLE')) envOverrides.portalTitle = str('VITE_SCHOOL_PORTAL_TITLE');
    if (str('VITE_SCHOOL_WELCOME_HEADLINE')) envOverrides.welcomeHeadline = str('VITE_SCHOOL_WELCOME_HEADLINE');
    if (str('VITE_SCHOOL_WELCOME_SUBHEADLINE')) envOverrides.welcomeSubheadline = str('VITE_SCHOOL_WELCOME_SUBHEADLINE');
    if (str('VITE_SCHOOL_ABOUT_TEXT')) envOverrides.aboutText = str('VITE_SCHOOL_ABOUT_TEXT');

    // Derive sensible defaults when a new school only sets VITE_SCHOOL_NAME
    if (envOverrides.schoolName && envOverrides.schoolName !== DEFAULT_SCHOOL_CONFIG.schoolName) {
      if (!envOverrides.shortName) envOverrides.shortName = envOverrides.schoolName;
      if (!envOverrides.schoolId) {
        envOverrides.schoolId = envOverrides.schoolName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
      }
      if (!envOverrides.stampTopText) {
        envOverrides.stampTopText = envOverrides.schoolName.toUpperCase();
      }
      if (!envOverrides.stampBottomText) {
        envOverrides.stampBottomText = envOverrides.motto
          ? envOverrides.motto.toUpperCase()
          : 'OFFICIAL SEAL';
      }
      if (!envOverrides.portalTitle) {
        envOverrides.portalTitle = `${envOverrides.schoolName} Academic Portal`;
      }
      if (!envOverrides.welcomeHeadline) {
        envOverrides.welcomeHeadline = `Welcome to ${envOverrides.schoolName}`;
      }
    }
  } catch {
    // Ignore in non-Vite execution contexts
  }
  return envOverrides;
}

/**
 * Resolves the active school configuration by merging:
 * 1. Default base config from this file (Hebron Choji Comprehensive School is the default)
 * 2. Optional build-time / runtime environment variables (`VITE_SCHOOL_*`)
 * 3. Saved dynamic CMS configuration from browser storage / Supabase if available
 * 4. Explicit component prop overrides
 */
export function getActiveSchoolConfig(overrides?: Partial<SchoolTemplateConfig>): SchoolTemplateConfig {
  // 1. Start with base defaults
  const resolved: SchoolTemplateConfig = { ...DEFAULT_SCHOOL_CONFIG };

  // 2. Apply Vite environment variables if defined at build/runtime
  const envOverrides = getEnvSchoolOverrides();
  Object.assign(resolved, envOverrides);

  // 3. Apply cached user/admin customizations from browser storage if present
  try {
    const cached =
      safeStorage.getItem(WEBSITE_CONFIG_CACHE_KEY) ||
      safeStorage.getItem(BRANDING_STORAGE_KEY) ||
      safeStorage.getItem(LEGACY_WEBSITE_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      // Automatically purge any stale branding cache from earlier legacy deployments
      if (
        (parsed.schoolName &&
          (parsed.schoolName.includes('Supreme') ||
            parsed.schoolName.includes('Eminent') ||
            parsed.schoolName.includes('ERCA'))) ||
        String(parsed.primaryColor || '').toLowerCase() === '#c2007f'
      ) {
        safeStorage.removeItem(BRANDING_STORAGE_KEY);
        safeStorage.removeItem(WEBSITE_CONFIG_CACHE_KEY);
        safeStorage.removeItem(LEGACY_WEBSITE_CACHE_KEY);
      } else {
        if (parsed.schoolId !== undefined && parsed.schoolId !== '') resolved.schoolId = parsed.schoolId;
        if (parsed.schoolName !== undefined && parsed.schoolName !== '') resolved.schoolName = parsed.schoolName;
        if (parsed.shortName !== undefined && parsed.shortName !== '') resolved.shortName = parsed.shortName;
        if (parsed.acronym !== undefined && parsed.acronym !== '') resolved.acronym = parsed.acronym;
        if (parsed.motto !== undefined) resolved.motto = parsed.motto;
        if (parsed.subMotto !== undefined) resolved.subMotto = parsed.subMotto;
        if (
          parsed.logoUrl !== undefined &&
          parsed.logoUrl !== '' &&
          !parsed.logoUrl.includes('supreme') &&
          !parsed.logoUrl.includes('erca')
        ) {
          resolved.logoUrl = parsed.logoUrl;
        }
        if (
          parsed.stampLogoUrl !== undefined &&
          !parsed.stampLogoUrl.includes('supreme') &&
          !parsed.stampLogoUrl.includes('erca')
        ) {
          resolved.stampLogoUrl = parsed.stampLogoUrl;
        }
        if (parsed.stampTopText !== undefined && parsed.stampTopText !== '' && !parsed.stampTopText.includes('SUPREME')) {
          resolved.stampTopText = parsed.stampTopText;
        }
        if (parsed.stampBottomText !== undefined && parsed.stampBottomText !== '' && !parsed.stampBottomText.includes('UROMI')) {
          resolved.stampBottomText = parsed.stampBottomText;
        }
        if (parsed.primaryColor !== undefined && parsed.primaryColor !== '') {
          resolved.primaryColor = sanitizeHexColor(parsed.primaryColor, resolved.primaryColor);
        }
        if (parsed.secondaryColor !== undefined && parsed.secondaryColor !== '') {
          resolved.secondaryColor = sanitizeHexColor(parsed.secondaryColor, resolved.secondaryColor);
        }
        if (parsed.accentColor !== undefined && parsed.accentColor !== '') {
          resolved.accentColor = sanitizeHexColor(parsed.accentColor, resolved.accentColor);
        }
        if (parsed.websiteUrl !== undefined && parsed.websiteUrl !== '') resolved.websiteUrl = parsed.websiteUrl;
        if (parsed.studentIdPrefixPrimary !== undefined && parsed.studentIdPrefixPrimary !== '') {
          resolved.studentIdPrefixPrimary = String(parsed.studentIdPrefixPrimary).trim().toUpperCase();
        }
        if (parsed.studentIdPrefixSecondary !== undefined && parsed.studentIdPrefixSecondary !== '') {
          resolved.studentIdPrefixSecondary = String(parsed.studentIdPrefixSecondary).trim().toUpperCase();
        }
        if (parsed.campusAddress !== undefined && parsed.campusAddress !== '' && !parsed.campusAddress.includes('Uromi')) {
          resolved.campusAddress = parsed.campusAddress;
        }
        if (parsed.cityState !== undefined && parsed.cityState !== '' && !parsed.cityState.includes('Edo')) {
          resolved.cityState = parsed.cityState;
        }
        if (parsed.country !== undefined && parsed.country !== '') resolved.country = parsed.country;
        if (
          parsed.phonePrimary !== undefined &&
          parsed.phonePrimary !== '' &&
          !parsed.phonePrimary.includes('8000000000')
        ) {
          resolved.phonePrimary = parsed.phonePrimary;
        }
        if (parsed.phoneSecondary !== undefined) resolved.phoneSecondary = parsed.phoneSecondary;
        if (parsed.emailContact !== undefined && parsed.emailContact !== '' && !parsed.emailContact.includes('supreme')) {
          resolved.emailContact = parsed.emailContact;
        }
        if (
          parsed.whatsAppNumber !== undefined &&
          parsed.whatsAppNumber !== '' &&
          !parsed.whatsAppNumber.includes('8000000000')
        ) {
          resolved.whatsAppNumber = parsed.whatsAppNumber;
        }
        if (parsed.visitingHours !== undefined && parsed.visitingHours !== '') resolved.visitingHours = parsed.visitingHours;
        if (parsed.principalName !== undefined && parsed.principalName !== '') resolved.principalName = parsed.principalName;
        if (parsed.principalTitle !== undefined && parsed.principalTitle !== '') resolved.principalTitle = parsed.principalTitle;
        if (parsed.portalTitle !== undefined && parsed.portalTitle !== '') resolved.portalTitle = parsed.portalTitle;
        if (parsed.admissionStatus !== undefined && parsed.admissionStatus !== '') resolved.admissionStatus = parsed.admissionStatus;
        if (
          parsed.welcomeHeadline !== undefined &&
          parsed.welcomeHeadline !== '' &&
          !parsed.welcomeHeadline.includes('Supreme') &&
          parsed.welcomeHeadline !== 'Welcome to Comprehensive Nursery School'
        ) {
          resolved.welcomeHeadline = parsed.welcomeHeadline;
        }
        if (parsed.welcomeSubheadline !== undefined && parsed.welcomeSubheadline !== '') {
          resolved.welcomeSubheadline = parsed.welcomeSubheadline;
        }
        if (parsed.aboutText !== undefined && parsed.aboutText !== '' && !parsed.aboutText.includes('Supreme')) {
          resolved.aboutText = parsed.aboutText;
        }
      }
    }
  } catch {
    // Storage access fallback
  }

  // 4. Apply direct overrides if supplied (e.g. from props or live CMS state)
  if (overrides) {
    for (const [key, val] of Object.entries(overrides)) {
      if (val !== undefined && val !== '') {
        (resolved as any)[key] = val;
      }
    }
  }

  Object.assign(resolved, normalizeSchoolIdentity(resolved));

  // Sanitize colour fields
  resolved.primaryColor = sanitizeHexColor(resolved.primaryColor, DEFAULT_SCHOOL_CONFIG.primaryColor);
  resolved.secondaryColor = sanitizeHexColor(resolved.secondaryColor, DEFAULT_SCHOOL_CONFIG.secondaryColor);
  resolved.accentColor = sanitizeHexColor(resolved.accentColor, DEFAULT_SCHOOL_CONFIG.accentColor);

  return resolved;
}

/**
 * Resolves the display domain/website for printed report cards, headers, and receipts.
 * Avoids leaking Comprehensive's domain onto a rebranded school's documents when websiteUrl
 * has not been explicitly customized yet.
 */
export function getReportCardWebsiteDisplay(config?: Partial<SchoolTemplateConfig>): string {
  const active = getActiveSchoolConfig(config);
  const rawWebsite = String(active.websiteUrl || '').trim();
  const domainCtx = getDomainDeploymentContext();
  const isDefaultComprehensive =
    active.schoolName.trim().toLowerCase() === DEFAULT_SCHOOL_CONFIG.schoolName.toLowerCase();

  if (
    rawWebsite &&
    (isDefaultComprehensive || rawWebsite.toLowerCase() !== DEFAULT_SCHOOL_CONFIG.websiteUrl.toLowerCase())
  ) {
    return rawWebsite.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  }

  if (domainCtx.hostname && domainCtx.hostname !== 'localhost' && domainCtx.hostname !== '127.0.0.1') {
    return domainCtx.hostname;
  }

  return rawWebsite || 'portal.11edu.com';
}

/**
 * Applies school colours and SEO/PWA document metadata onto the live DOM.
 */
export function applySchoolThemeToDocument(config: SchoolTemplateConfig): void {
  if (typeof document === 'undefined') return;

  const primary = sanitizeHexColor(config.primaryColor, DEFAULT_SCHOOL_CONFIG.primaryColor);
  const secondary = sanitizeHexColor(config.secondaryColor, DEFAULT_SCHOOL_CONFIG.secondaryColor);
  const accent = sanitizeHexColor(config.accentColor, DEFAULT_SCHOOL_CONFIG.accentColor);

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--school-primary', primary);
  rootStyle.setProperty('--school-primary-hover', lightenHex(primary, 0.08));
  rootStyle.setProperty('--school-secondary', secondary);
  rootStyle.setProperty('--school-accent', accent);
  rootStyle.setProperty('--rc-navy', primary);
  rootStyle.setProperty('--rc-gold', accent);

  const titleText = `${config.schoolName} Portal`;
  document.title = titleText;

  const setMeta = (selector: string, content: string | undefined) => {
    if (!content) return;
    const el = document.querySelector(selector);
    if (el) el.setAttribute('content', content);
  };

  setMeta('meta[name="theme-color"]', primary);
  setMeta('meta[name="apple-mobile-web-app-title"]', config.shortName || config.schoolName);
  setMeta('meta[name="description"]', config.welcomeSubheadline || `${config.schoolName} Academic Portal`);
  setMeta('meta[property="og:title"]', titleText);
  setMeta('meta[property="og:description"]', config.welcomeSubheadline || `${config.schoolName} Academic Portal`);
  setMeta('meta[property="og:site_name"]', config.schoolName);
  setMeta('meta[name="twitter:title"]', titleText);
  setMeta('meta[name="twitter:description"]', config.welcomeSubheadline || `${config.schoolName} Academic Portal`);
}

/**
 * Persists updated branding settings locally and dispatches a live update event.
 */
export function saveSchoolBrandingLocally(updates: Partial<SchoolTemplateConfig>): SchoolTemplateConfig {
  const current = getActiveSchoolConfig();
  const updated: SchoolTemplateConfig = { ...current, ...updates };

  try {
    const json = JSON.stringify(updated);
    safeStorage.setItem(BRANDING_STORAGE_KEY, json);
    safeStorage.setItem(WEBSITE_CONFIG_CACHE_KEY, json);
    safeStorage.setItem(LEGACY_WEBSITE_CACHE_KEY, json);
  } catch (e) {
    console.warn('Failed to save branding locally:', e);
  }

  applySchoolThemeToDocument(updated);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('school_branding_updated', { detail: updated }));
  }

  return updated;
}

/**
 * Standard WhatsApp link generator using active school configuration.
 */
export function getSchoolWhatsAppLink(
  phoneOrWhatsApp?: string,
  message?: string,
  schoolName?: string
): string {
  const active = getActiveSchoolConfig();
  const targetNumber = (phoneOrWhatsApp || active.whatsAppNumber || active.phonePrimary || '').replace(/[^0-9]/g, '');
  const cleanNumber = targetNumber.startsWith('0') ? `234${targetNumber.slice(1)}` : targetNumber;
  const name = schoolName || active.schoolName;
  const text =
    message || `Hello ${name}, I would like to make an enquiry regarding admissions and academic programmes.`;
  return cleanNumber ? `https://wa.me/${cleanNumber}?text=${encodeURIComponent(text)}` : '#';
}
