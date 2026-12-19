import React, { useState, useRef, useEffect } from 'react';
import {
  SchoolTemplateConfig,
  DEFAULT_SCHOOL_CONFIG,
  getActiveSchoolConfig,
  saveSchoolBrandingLocally,
  sanitizeHexColor,
  getDomainDeploymentContext
} from '../config/schoolConfig';
import { FirebaseService } from '../services/firebaseService';
import { WebsiteConfig } from '../types';
import {
  Building2,
  Image as ImageIcon,
  Upload,
  CheckCircle2,
  AlertCircle,
  X,
  MapPin,
  Stamp,
  Sparkles,
  RefreshCw,
  FileText,
  Palette,
  Globe,
  RotateCcw
} from 'lucide-react';

interface BrandingSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  websiteConfig?: WebsiteConfig;
  onUpdateWebsiteConfig?: (config: WebsiteConfig) => void;
}

const COLOR_PRESETS: Array<{
  label: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}> = [
  { label: 'Comprehensive Pink & Black', primaryColor: '#5e2b43', secondaryColor: '#0b0b0b', accentColor: '#a84a69' },
  { label: 'Royal Emerald & Gold', primaryColor: '#064e3b', secondaryColor: '#022c22', accentColor: '#fbbf24' },
  { label: 'Crimson Heritage', primaryColor: '#7f1d1d', secondaryColor: '#450a0a', accentColor: '#a84a69' },
  { label: 'Oxford Cobalt & Sky', primaryColor: '#1e3a8a', secondaryColor: '#0f172a', accentColor: '#38bdf8' },
  { label: 'Imperial Plum & Amber', primaryColor: '#4c1d95', secondaryColor: '#2e1065', accentColor: '#a84a69' },
  { label: 'Slate Charcoal & Mint', primaryColor: '#1e293b', secondaryColor: '#0f172a', accentColor: '#10b981' }
];

function buildInitialFormData(websiteConfig?: WebsiteConfig): SchoolTemplateConfig {
  const active = getActiveSchoolConfig(websiteConfig);
  return {
    schoolId: websiteConfig?.schoolId || active.schoolId || 'dominion',
    schoolName: websiteConfig?.schoolName || active.schoolName || '',
    shortName: websiteConfig?.shortName || active.shortName || '',
    acronym: websiteConfig?.acronym || active.acronym || '',
    motto: websiteConfig?.motto || active.motto || '',
    subMotto: websiteConfig?.subMotto || active.subMotto || '',
    logoUrl: websiteConfig?.logoUrl || active.logoUrl || '/school-logo.png',
    stampLogoUrl: websiteConfig?.stampLogoUrl || active.stampLogoUrl || '/school-logo.png',
    stampTopText: websiteConfig?.stampTopText || active.stampTopText || '',
    stampBottomText: websiteConfig?.stampBottomText || active.stampBottomText || '',
    primaryColor: sanitizeHexColor(websiteConfig?.primaryColor || active.primaryColor, DEFAULT_SCHOOL_CONFIG.primaryColor),
    secondaryColor: sanitizeHexColor(websiteConfig?.secondaryColor || active.secondaryColor, DEFAULT_SCHOOL_CONFIG.secondaryColor),
    accentColor: sanitizeHexColor(websiteConfig?.accentColor || active.accentColor, DEFAULT_SCHOOL_CONFIG.accentColor),
    websiteUrl: websiteConfig?.websiteUrl || active.websiteUrl || '',
    studentIdPrefixPrimary: websiteConfig?.studentIdPrefixPrimary || active.studentIdPrefixPrimary || 'HCCS',
    studentIdPrefixSecondary: websiteConfig?.studentIdPrefixSecondary || active.studentIdPrefixSecondary || 'HCCS',
    campusAddress: websiteConfig?.campusAddress || active.campusAddress || '',
    cityState: websiteConfig?.cityState || active.cityState || '',
    country: websiteConfig?.country || active.country || 'Nigeria',
    phonePrimary: websiteConfig?.phonePrimary || active.phonePrimary || '',
    phoneSecondary: websiteConfig?.phoneSecondary || active.phoneSecondary || '',
    emailContact: websiteConfig?.emailContact || active.emailContact || '',
    whatsAppNumber: websiteConfig?.whatsAppNumber || active.whatsAppNumber || '',
    visitingHours: websiteConfig?.visitingHours || active.visitingHours || '',
    admissionStatus: websiteConfig?.admissionStatus || active.admissionStatus || '',
    principalName: websiteConfig?.principalName || active.principalName || '',
    principalTitle: websiteConfig?.principalTitle || active.principalTitle || 'Principal / Administrator',
    portalTitle: websiteConfig?.portalTitle || active.portalTitle || 'Academic Management & Student Result Portal',
    welcomeHeadline: websiteConfig?.welcomeHeadline || active.welcomeHeadline || '',
    welcomeSubheadline: websiteConfig?.welcomeSubheadline || active.welcomeSubheadline || '',
    aboutText: websiteConfig?.aboutText || active.aboutText || ''
  };
}

export const BrandingSettingsModal: React.FC<BrandingSettingsModalProps> = ({
  isOpen,
  onClose,
  websiteConfig,
  onUpdateWebsiteConfig
}) => {
  const [formData, setFormData] = useState<SchoolTemplateConfig>(() => buildInitialFormData(websiteConfig));
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'identity' | 'theme' | 'logo' | 'contact' | 'stamp' | 'portal'>('identity');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const domainCtx = getDomainDeploymentContext();

  useEffect(() => {
    if (isOpen) {
      setFormData(buildInitialFormData(websiteConfig));
      setSuccessMessage(null);
      setErrorMessage(null);
    }
  }, [isOpen, websiteConfig]);

  if (!isOpen) return null;

  const handleFieldChange = (field: keyof SchoolTemplateConfig, value: string) => {
    setFormData((prev) => {
      const updated = { ...prev, [field]: value };
      if (field === 'schoolName') {
        if (!prev.stampTopText || prev.stampTopText === prev.schoolName.toUpperCase()) {
          updated.stampTopText = value.toUpperCase();
        }
        if (!prev.schoolId || prev.schoolId === prev.schoolName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')) {
          updated.schoolId = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        }
      }
      return updated;
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage('Please upload a valid image file (PNG, JPG, SVG, or WEBP).');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setErrorMessage('Image file is too large. Please select an image under 2MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawResult = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const maxDim = 512;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (file.type === 'image/jpeg') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
          }
          ctx.drawImage(img, 0, 0, w, h);
          const mime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
          const optimized = canvas.toDataURL(mime, 0.9);
          setFormData((prev) => ({ ...prev, logoUrl: optimized, stampLogoUrl: optimized }));
        } else {
          setFormData((prev) => ({ ...prev, logoUrl: rawResult, stampLogoUrl: rawResult }));
        }
        setErrorMessage(null);
      };
      img.onerror = () => {
        setFormData((prev) => ({ ...prev, logoUrl: rawResult, stampLogoUrl: rawResult }));
        setErrorMessage(null);
      };
      img.src = rawResult;
    };
    reader.onerror = () => {
      setErrorMessage('Failed to read image file. Please try again or use a direct URL.');
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.schoolName.trim()) {
      setErrorMessage('School Name is required.');
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    const sanitizedPrimary = sanitizeHexColor(formData.primaryColor, DEFAULT_SCHOOL_CONFIG.primaryColor);
    const sanitizedSecondary = sanitizeHexColor(formData.secondaryColor, DEFAULT_SCHOOL_CONFIG.secondaryColor);
    const sanitizedAccent = sanitizeHexColor(formData.accentColor, DEFAULT_SCHOOL_CONFIG.accentColor);
    const normalizedSlug =
      (formData.schoolId || formData.schoolName)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || 'school';

    const brandingPayload: Partial<WebsiteConfig> = {
      ...(websiteConfig || {}),
      schoolId: normalizedSlug,
      schoolName: formData.schoolName.trim(),
      shortName: (formData.shortName || formData.schoolName).trim(),
      acronym: (formData.acronym || '').trim().toUpperCase(),
      motto: (formData.motto || '').trim(),
      subMotto: (formData.subMotto || '').trim(),
      logoUrl: formData.logoUrl.trim(),
      stampLogoUrl: (formData.stampLogoUrl || formData.logoUrl || '').trim(),
      stampTopText: (formData.stampTopText || formData.schoolName).trim().toUpperCase(),
      stampBottomText: (formData.stampBottomText || formData.motto || 'OFFICIAL SEAL').trim().toUpperCase(),
      primaryColor: sanitizedPrimary,
      secondaryColor: sanitizedSecondary,
      accentColor: sanitizedAccent,
      websiteUrl: (formData.websiteUrl || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''),
      studentIdPrefixPrimary: (formData.studentIdPrefixPrimary || 'HCCS').trim().toUpperCase(),
      studentIdPrefixSecondary: (formData.studentIdPrefixSecondary || 'HCCS').trim().toUpperCase(),
      campusAddress: (formData.campusAddress || '').trim(),
      cityState: (formData.cityState || '').trim(),
      country: (formData.country || 'Nigeria').trim(),
      phonePrimary: (formData.phonePrimary || '').trim(),
      phoneSecondary: (formData.phoneSecondary || '').trim(),
      emailContact: (formData.emailContact || '').trim(),
      whatsAppNumber: (formData.whatsAppNumber || formData.phonePrimary || '').trim(),
      visitingHours: (formData.visitingHours || '').trim(),
      admissionStatus: (formData.admissionStatus || '').trim(),
      principalName: (formData.principalName || '').trim(),
      principalTitle: (formData.principalTitle || 'Principal / Administrator').trim(),
      portalTitle: (formData.portalTitle || '').trim(),
      welcomeHeadline: (formData.welcomeHeadline || '').trim(),
      welcomeSubheadline: (formData.welcomeSubheadline || '').trim(),
      aboutText: (formData.aboutText || '').trim()
    };

    try {
      const savedConfig = saveSchoolBrandingLocally(brandingPayload);

      const result = await FirebaseService.saveWebsiteConfig(brandingPayload);

      if (onUpdateWebsiteConfig) {
        onUpdateWebsiteConfig(result.config || (savedConfig as WebsiteConfig));
      }

      setSuccessMessage('School settings saved! Branding, colours, domain, report cards, and stamps are updated.');
      setTimeout(() => {
        setSuccessMessage(null);
        onClose();
      }, 1400);
    } catch (err: any) {
      console.error('Error saving branding settings:', err);
      setErrorMessage(err.message || 'Failed to save settings to Supabase. Changes are applied locally.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      id="branding-settings-modal-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-sm overflow-y-auto"
    >
      <div className="flex flex-col w-full max-w-4xl max-h-[92vh] bg-slate-900 border border-pink-500/30 rounded-2xl shadow-2xl overflow-hidden text-slate-100 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-950 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-pink-500/20 border border-pink-500/40 text-pink-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-black text-white font-serif tracking-tight">
                  11 EDU School &amp; Portal Settings
                </h2>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 text-pink-300 border border-slate-700">
                  ID: {formData.schoolId || 'school'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                White-label configuration — updates homepage, portal theme, report cards, stamps, and domains
              </p>
            </div>
          </div>
          <button
            id="close-branding-modal-btn"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-6 gap-2 sm:gap-4 overflow-x-auto text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('identity')}
            className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'identity'
                ? 'border-pink-400 text-pink-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Identity &amp; IDs</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('theme')}
            className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'theme'
                ? 'border-pink-400 text-pink-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Palette className="w-4 h-4" />
            <span>Colours &amp; Domain</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('logo')}
            className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'logo'
                ? 'border-pink-400 text-pink-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>Logo / Crest</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('contact')}
            className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'contact'
                ? 'border-pink-400 text-pink-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Address &amp; Contacts</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('stamp')}
            className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'stamp'
                ? 'border-pink-400 text-pink-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Stamp className="w-4 h-4" />
            <span>Official Stamp</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('portal')}
            className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'portal'
                ? 'border-pink-400 text-pink-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Portal Content</span>
          </button>
        </div>

        {/* Notifications */}
        {successMessage && (
          <div className="mx-6 mt-4 p-3 bg-emerald-500/20 border border-emerald-500/40 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="mx-6 mt-4 p-3 bg-rose-500/20 border border-rose-500/40 rounded-xl text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* TAB 1: School Identity */}
          {activeTab === 'identity' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Full School Name <span className="text-pink-400">*</span>
                  </label>
                  <input
                    id="branding-school-name-input"
                    type="text"
                    required
                    value={formData.schoolName}
                    onChange={(e) => handleFieldChange('schoolName', e.target.value)}
                    placeholder="e.g. St. Benedict International Academy"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white font-semibold focus:outline-none focus:border-pink-400"
                  />
                  <span className="text-[11px] text-slate-400 mt-1 block">
                    Appears on result sheets, broadsheets, student report cards, and browser titles.
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Acronym / Initials
                  </label>
                  <input
                    id="branding-acronym-input"
                    type="text"
                    value={formData.acronym}
                    onChange={(e) => handleFieldChange('acronym', e.target.value)}
                    placeholder="e.g. SBIA"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-pink-300 font-bold uppercase focus:outline-none focus:border-pink-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Short / Everyday Name
                  </label>
                  <input
                    id="branding-short-name-input"
                    type="text"
                    value={formData.shortName}
                    onChange={(e) => handleFieldChange('shortName', e.target.value)}
                    placeholder="e.g. St. Benedict"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    School ID Slug
                  </label>
                  <input
                    id="branding-school-id-input"
                    type="text"
                    value={formData.schoolId}
                    onChange={(e) => handleFieldChange('schoolId', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    placeholder="e.g. st-benedict"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono text-emerald-300 focus:outline-none focus:border-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Primary School Motto
                  </label>
                  <input
                    id="branding-motto-input"
                    type="text"
                    value={formData.motto}
                    onChange={(e) => handleFieldChange('motto', e.target.value)}
                    placeholder="e.g. Excellence, Discipline & Integrity"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white italic focus:outline-none focus:border-pink-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Sub-Motto / Campus Tagline
                  </label>
                  <input
                    id="branding-sub-motto-input"
                    type="text"
                    value={formData.subMotto}
                    onChange={(e) => handleFieldChange('subMotto', e.target.value)}
                    placeholder="e.g. Victoria Island Campus"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Head of School / Principal
                  </label>
                  <input
                    type="text"
                    value={formData.principalName}
                    onChange={(e) => handleFieldChange('principalName', e.target.value)}
                    placeholder="e.g. Dr. A. O. Eze"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Head Title
                  </label>
                  <input
                    type="text"
                    value={formData.principalTitle}
                    onChange={(e) => handleFieldChange('principalTitle', e.target.value)}
                    placeholder="e.g. Principal / Administrator"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-pink-300">
                    Admission / Student ID Prefixes (Optional)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Only affects newly generated Student IDs
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Nursery &amp; Primary Prefix
                    </label>
                    <input
                      type="text"
                      value={formData.studentIdPrefixPrimary || 'HCCS'}
                      onChange={(e) => handleFieldChange('studentIdPrefixPrimary', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      placeholder="HCCS"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono uppercase text-white focus:outline-none focus:border-pink-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Secondary School Prefix
                    </label>
                    <input
                      type="text"
                      value={formData.studentIdPrefixSecondary || 'HCCS'}
                      onChange={(e) => handleFieldChange('studentIdPrefixSecondary', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      placeholder="DSS"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono uppercase text-white focus:outline-none focus:border-pink-400"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Colours & Domain */}
          {activeTab === 'theme' && (
            <div className="space-y-5">
              {/* Brand Colors */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-white">School Brand Colour Palette</h4>
                    <p className="text-xs text-slate-400">
                      Controls navigation bars, homepage banners, report card mastheads, stamps, and mobile theme colour.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        primaryColor: DEFAULT_SCHOOL_CONFIG.primaryColor,
                        secondaryColor: DEFAULT_SCHOOL_CONFIG.secondaryColor,
                        accentColor: DEFAULT_SCHOOL_CONFIG.accentColor
                      }))
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Default</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-2">
                      Primary Brand Colour
                    </label>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="color"
                        value={sanitizeHexColor(formData.primaryColor, DEFAULT_SCHOOL_CONFIG.primaryColor)}
                        onChange={(e) => handleFieldChange('primaryColor', e.target.value)}
                        className="w-10 h-10 rounded-lg border border-slate-700 bg-transparent cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        value={formData.primaryColor}
                        onChange={(e) => handleFieldChange('primaryColor', e.target.value)}
                        placeholder="#5e2b43"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-pink-400"
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-2">
                      Secondary / Dark Surface
                    </label>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="color"
                        value={sanitizeHexColor(formData.secondaryColor, DEFAULT_SCHOOL_CONFIG.secondaryColor)}
                        onChange={(e) => handleFieldChange('secondaryColor', e.target.value)}
                        className="w-10 h-10 rounded-lg border border-slate-700 bg-transparent cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        value={formData.secondaryColor}
                        onChange={(e) => handleFieldChange('secondaryColor', e.target.value)}
                        placeholder="#0b0b0b"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-pink-400"
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-2">
                      Accent / Highlight Colour
                    </label>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="color"
                        value={sanitizeHexColor(formData.accentColor, DEFAULT_SCHOOL_CONFIG.accentColor)}
                        onChange={(e) => handleFieldChange('accentColor', e.target.value)}
                        className="w-10 h-10 rounded-lg border border-slate-700 bg-transparent cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        value={formData.accentColor}
                        onChange={(e) => handleFieldChange('accentColor', e.target.value)}
                        placeholder="#a84a69"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-pink-400"
                      />
                    </div>
                  </div>
                </div>

                {/* Preset Palettes */}
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                    Quick Theme Presets
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            primaryColor: preset.primaryColor,
                            secondaryColor: preset.secondaryColor,
                            accentColor: preset.accentColor
                          }))
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-2 transition cursor-pointer"
                      >
                        <span className="flex items-center -space-x-1">
                          <span className="w-3.5 h-3.5 rounded-full border border-white/30" style={{ backgroundColor: preset.primaryColor }} />
                          <span className="w-3.5 h-3.5 rounded-full border border-white/30" style={{ backgroundColor: preset.accentColor }} />
                        </span>
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Mini Preview */}
                <div
                  className="rounded-xl p-4 border border-white/10 flex flex-wrap items-center justify-between gap-3"
                  style={{
                    background: `linear-gradient(135deg, ${sanitizeHexColor(formData.secondaryColor, '#0b0b0b')}, ${sanitizeHexColor(formData.primaryColor, '#5e2b43')})`
                  }}
                >
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider" style={{ color: sanitizeHexColor(formData.accentColor, '#a84a69') }}>
                      Live Brand Header Preview
                    </div>
                    <div className="text-base font-serif font-bold text-white mt-0.5">
                      {formData.schoolName || 'School Name'}
                    </div>
                  </div>
                  <span
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-950"
                    style={{ backgroundColor: sanitizeHexColor(formData.accentColor, '#a84a69') }}
                  >
                    Portal Accent Button
                  </span>
                </div>
              </div>

              {/* Domain / Subdomain */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-pink-400" />
                  <h4 className="text-sm font-bold text-white">Portal Domain / 11 EDU Subdomain</h4>
                </div>
                <input
                  id="branding-website-url-input"
                  type="text"
                  value={formData.websiteUrl}
                  onChange={(e) => handleFieldChange('websiteUrl', e.target.value)}
                  placeholder="e.g. portal.schoolname.com or schoolname.11edu.com"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-pink-400"
                />
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Printed on student report cards and used as the school&apos;s canonical portal URL. Supports custom domains (e.g.{' '}
                  <code className="text-pink-300">portal.schoolname.com</code>) and 11 EDU subdomains (e.g.{' '}
                  <code className="text-pink-300">schoolname.11edu.com</code>).
                  {domainCtx.hostname && domainCtx.hostname !== 'localhost' ? (
                    <> Current active host: <code className="text-emerald-300">{domainCtx.hostname}</code>.</>
                  ) : null}
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: School Logo / Crest */}
          {activeTab === 'logo' && (
            <div className="space-y-5">
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row items-center gap-6">
                <div className="relative w-32 h-32 rounded-2xl bg-slate-900 border-2 border-dashed border-pink-500/40 p-2 flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                  {formData.logoUrl ? (
                    <img
                      src={formData.logoUrl}
                      alt="School Logo Preview"
                      className="max-w-full max-h-full object-contain"
                      onError={(e) => {
                        (e.currentTarget as HTMLElement).style.opacity = '0.5';
                      }}
                    />
                  ) : (
                    <ImageIcon className="w-10 h-10 text-slate-600" />
                  )}
                </div>

                <div className="flex-1 space-y-3 text-center sm:text-left w-full">
                  <div>
                    <h4 className="text-sm font-bold text-white">Upload School Logo / Crest</h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Upload an emblem, crest, or school logo (PNG, JPG, SVG, or WEBP under 2MB).
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <button
                      id="upload-logo-file-btn"
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 bg-pink-500 hover:bg-pink-400 text-slate-950 text-xs font-bold rounded-xl flex items-center gap-2 transition cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Choose File from Device</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleFieldChange('logoUrl', '/school-logo.png')}
                      className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reset to Standard Crest</span>
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Or Paste Direct Image Link (URL)
                </label>
                <input
                  type="text"
                  value={formData.logoUrl}
                  onChange={(e) => handleFieldChange('logoUrl', e.target.value)}
                  placeholder="e.g. https://example.com/logo.png or /school-logo.png"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-pink-400"
                />
              </div>
            </div>
          )}

          {/* TAB 4: Address & Contacts */}
          {activeTab === 'contact' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Campus Physical Address
                </label>
                <input
                  id="branding-address-input"
                  type="text"
                  value={formData.campusAddress}
                  onChange={(e) => handleFieldChange('campusAddress', e.target.value)}
                  placeholder="e.g. Plot 14 Academic Boulevard, Victoria Island"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    City &amp; State
                  </label>
                  <input
                    type="text"
                    value={formData.cityState}
                    onChange={(e) => handleFieldChange('cityState', e.target.value)}
                    placeholder="e.g. Lagos State"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Country
                  </label>
                  <input
                    type="text"
                    value={formData.country}
                    onChange={(e) => handleFieldChange('country', e.target.value)}
                    placeholder="e.g. Nigeria"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Official Enquiries Email
                  </label>
                  <input
                    type="email"
                    value={formData.emailContact}
                    onChange={(e) => handleFieldChange('emailContact', e.target.value)}
                    placeholder="e.g. enquiries@schoolname.com"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Primary Phone Number
                  </label>
                  <input
                    type="text"
                    value={formData.phonePrimary}
                    onChange={(e) => handleFieldChange('phonePrimary', e.target.value)}
                    placeholder="e.g. +2348012345678"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Secondary Phone
                  </label>
                  <input
                    type="text"
                    value={formData.phoneSecondary}
                    onChange={(e) => handleFieldChange('phoneSecondary', e.target.value)}
                    placeholder="Optional second line"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    WhatsApp Hotline
                  </label>
                  <input
                    type="text"
                    value={formData.whatsAppNumber}
                    onChange={(e) => handleFieldChange('whatsAppNumber', e.target.value)}
                    placeholder="e.g. +2348012345678"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: Official Rubber Stamp */}
          {activeTab === 'stamp' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                      Stamp Outer Rim Top Text
                    </label>
                    <input
                      type="text"
                      value={formData.stampTopText}
                      onChange={(e) => handleFieldChange('stampTopText', e.target.value.toUpperCase())}
                      placeholder="e.g. ST. BENEDICT INTERNATIONAL ACADEMY"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-pink-300 font-bold uppercase focus:outline-none focus:border-pink-400"
                    />
                    <span className="text-[11px] text-slate-400 mt-1 block">
                      Usually the uppercase school name running along the top curve of the seal.
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                      Stamp Outer Rim Bottom Text
                    </label>
                    <input
                      type="text"
                      value={formData.stampBottomText}
                      onChange={(e) => handleFieldChange('stampBottomText', e.target.value.toUpperCase())}
                      placeholder="e.g. DISCIPLINE & EXCELLENCE • SEAL"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-pink-300 font-bold uppercase focus:outline-none focus:border-pink-400"
                    />
                    <span className="text-[11px] text-slate-400 mt-1 block">
                      Usually the school motto, location, or &quot;OFFICIAL SEAL&quot;.
                    </span>
                  </div>
                </div>

                {/* Stamp Live Visual Preview */}
                <div className="flex flex-col items-center justify-center p-6 bg-white rounded-2xl border border-slate-700 text-center">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">
                    Live Stamp Seal Preview
                  </span>
                  <div
                    className="w-44 h-28 rounded-full border-4 border-dashed p-1 flex items-center justify-center shadow-sm relative select-none"
                    style={{
                      borderColor: sanitizeHexColor(formData.primaryColor, '#5e2b43'),
                      color: sanitizeHexColor(formData.primaryColor, '#5e2b43'),
                      backgroundColor: 'rgba(248, 250, 252, 0.7)'
                    }}
                  >
                    <div
                      className="w-full h-full rounded-full border-2 flex flex-col items-center justify-center p-2 text-center"
                      style={{ borderColor: sanitizeHexColor(formData.primaryColor, '#5e2b43') }}
                    >
                      <span className="text-[8px] font-black tracking-tight uppercase leading-tight">
                        {formData.stampTopText || formData.schoolName || 'OFFICIAL SCHOOL SEAL'}
                      </span>
                      <div
                        className="w-7 h-7 my-1 rounded-full border flex items-center justify-center"
                        style={{ borderColor: sanitizeHexColor(formData.primaryColor, '#5e2b43') }}
                      >
                        <Stamp className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[7px] font-bold tracking-tight uppercase leading-tight">
                        {formData.stampBottomText || formData.motto || 'APPROVED • SEAL'}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-500 mt-3">
                    Rendered in your school&apos;s primary colour on all printed report cards &amp; broadsheets.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: Landing Page & Portal Content */}
          {activeTab === 'portal' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Homepage Welcome Headline
                </label>
                <input
                  id="branding-welcome-headline-input"
                  type="text"
                  value={formData.welcomeHeadline}
                  onChange={(e) => handleFieldChange('welcomeHeadline', e.target.value)}
                  placeholder="e.g. Welcome to St. Benedict International Academy"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Welcome Subheadline / Tagline
                </label>
                <input
                  id="branding-welcome-subheadline-input"
                  type="text"
                  value={formData.welcomeSubheadline}
                  onChange={(e) => handleFieldChange('welcomeSubheadline', e.target.value)}
                  placeholder="e.g. Nurturing Future Global Leaders Through Standard Instruction & Care"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Portal Header Subtitle
                  </label>
                  <input
                    type="text"
                    value={formData.portalTitle}
                    onChange={(e) => handleFieldChange('portalTitle', e.target.value)}
                    placeholder="e.g. Academic Assessment & Student Result Management System"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Admission Status Notice
                  </label>
                  <input
                    type="text"
                    value={formData.admissionStatus}
                    onChange={(e) => handleFieldChange('admissionStatus', e.target.value)}
                    placeholder="e.g. Admissions Ongoing for 2025/2026 Academic Session"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Campus Visiting &amp; Enquiry Hours
                </label>
                <input
                  type="text"
                  value={formData.visitingHours}
                  onChange={(e) => handleFieldChange('visitingHours', e.target.value)}
                  placeholder="e.g. Mon – Fri: 8:00 AM – 4:00 PM"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  About School Overview
                </label>
                <textarea
                  rows={3}
                  value={formData.aboutText}
                  onChange={(e) => handleFieldChange('aboutText', e.target.value)}
                  placeholder="A concise summary of the institution's heritage, values, and academic excellence."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-pink-400 resize-none"
                />
              </div>
            </div>
          )}

          {/* Footer Action Buttons */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs sm:text-sm font-semibold transition cursor-pointer"
            >
              Cancel
            </button>

            <button
              id="save-branding-submit-btn"
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-pink-600 hover:from-pink-400 hover:to-pink-500 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-pink-500/20 transition cursor-pointer disabled:opacity-50 flex items-center gap-2"
            >
              {isSaving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Saving Settings...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save School Settings</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
