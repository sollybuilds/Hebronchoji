/**
 * Print Utility for School Management Portal
 * Provides isolated, clean printing of result sheets, report cards, and broadsheets
 * without printing any background website pages, navigation, or unrelated images.
 */

import { getActiveSchoolConfig, sanitizeHexColor, lightenHex } from '../config/schoolConfig';

const PRINT_FRAME_ID = 'school-portal-print-isolation-frame';

const buildActiveSchoolPrintThemeCss = () => {
  const active = getActiveSchoolConfig();
  const primary = sanitizeHexColor(active.primaryColor, '#5e2b43');
  const secondary = sanitizeHexColor(active.secondaryColor, '#0b0b0b');
  const accent = sanitizeHexColor(active.accentColor, '#a84a69');
  return `:root {
    --school-primary: ${primary};
    --school-primary-hover: ${lightenHex(primary, 0.08)};
    --school-secondary: ${secondary};
    --school-accent: ${accent};
    --rc-navy: ${primary};
    --rc-gold: ${accent};
  }`;
};

const REPORT_CARD_PAGE_CSS = `
  @page { size: A4 portrait; margin: 0; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
  }
  * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color-adjust: exact !important;
  }
`;

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const isTouchDevice = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);

// Collect existing stylesheets and style tags to preserve Tailwind styles & fonts
const collectAppStyles = () =>
  Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map((el) => el.outerHTML)
    .join('\n');

const standardPrintCss = (elementId: string) => `
  @page {
    size: A4 portrait;
    margin: 0;
  }

  * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color-adjust: exact !important;
    box-sizing: border-box !important;
  }

  html, body {
    background: #ffffff !important;
    color: #000000 !important;
    margin: 0 !important;
    padding: 0 !important;
    width: 100% !important;
    min-height: 0 !important;
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
    font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
  }

  body {
    line-height: 1.2 !important;
  }

  /* Hide all screen-only / action controls */
  .no-print,
  .print\\:hidden,
  button,
  nav,
  header,
  footer,
  [role="button"] {
    display: none !important;
  }

  /* Suppress any images outside of the official document container */
  img:not(#${elementId} img) {
    display: none !important;
  }

  #${elementId} {
    display: flex !important;
    flex-direction: column !important;
    position: relative !important;
    width: 210mm !important;
    max-width: 210mm !important;
    margin: 0 auto !important;
    padding: 4mm 5mm !important;
    border: none !important;
    box-shadow: none !important;
    background: #ffffff !important;
    overflow: visible !important;
    page-break-inside: auto !important;
    break-inside: auto !important;
  }

  #${elementId} * {
    line-height: 1.35 !important;
  }

  #${elementId} table {
    font-size: 12px !important;
  }

  #${elementId} th,
  #${elementId} td {
    padding: 4px 5px !important;
  }

  table {
    width: 100% !important;
    page-break-inside: auto !important;
    border-collapse: collapse !important;
    table-layout: fixed !important;
  }

  tr {
    page-break-inside: avoid !important;
    page-break-after: auto !important;
  }

  thead {
    display: table-header-group !important;
  }

  tfoot {
    display: table-footer-group !important;
  }
`;

interface PrintFrameRequest {
  documentTitle: string;
  headStyles: string;
  bodyMarkup: string;
}

/**
 * Writes the given markup into a hidden iframe and opens the browser print dialog
 * once fonts and images inside that frame have settled.
 */
function printMarkupInIsolatedFrame({ documentTitle, headStyles, bodyMarkup }: PrintFrameRequest): boolean {
  // Remove any previous temporary print iframe
  document.getElementById(PRINT_FRAME_ID)?.remove();

  // Create a fresh hidden iframe isolated from the main page DOM
  const iframe = document.createElement('iframe');
  iframe.id = PRINT_FRAME_ID;
  iframe.setAttribute('aria-hidden', 'true');
  Object.assign(iframe.style, {
    position: 'fixed',
    top: '-9999px',
    left: '-9999px',
    width: '1000px',
    height: '1400px',
    border: '0',
    opacity: '0',
    pointerEvents: 'none'
  });
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!frameDoc) {
    console.warn('Unable to access print frame document. Falling back to window.print()');
    window.print();
    return false;
  }

  let hasPrinted = false;

  const triggerPrint = () => {
    if (hasPrinted) return;
    hasPrinted = true;

    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (err) {
      console.warn('Iframe print failed, falling back to window.print():', err);
      window.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.remove();
        }
      }, 2000);
    }
  };

  const waitForPrintFrame = () =>
    new Promise<void>((resolve) => {
      if (frameDoc.readyState === 'complete') {
        resolve();
        return;
      }

      frameDoc.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
      frameDoc.addEventListener('load', () => resolve(), { once: true });
    });

  const waitForImages = () =>
    new Promise<void>((resolve) => {
      const images = Array.from(frameDoc.querySelectorAll('img'));

      if (images.length === 0) {
        resolve();
        return;
      }

      let resolvedCount = 0;
      const onComplete = () => {
        resolvedCount += 1;
        if (resolvedCount >= images.length) {
          resolve();
        }
      };

      images.forEach((img) => {
        if (img.complete) {
          onComplete();
          return;
        }

        img.addEventListener('load', onComplete, { once: true });
        img.addEventListener('error', onComplete, { once: true });
        setTimeout(onComplete, 1000);
      });
    });

  frameDoc.open();
  frameDoc.write(`
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <title>${documentTitle}</title>
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          ${headStyles}
        </head>
        <body>
          ${bodyMarkup}
        </body>
      </html>
    `);
  frameDoc.close();

  setTimeout(async () => {
    try {
      await waitForPrintFrame();
      await waitForImages();
    } catch {
      // Ignore and continue with the print fallback. This prevents the print preview from hanging.
    } finally {
      triggerPrint();
    }
  }, 150);

  return true;
}

export function printElementDirectly(elementId: string, documentTitle?: string): boolean {
  try {
    // Mobile Safari and Chrome do not reliably print hidden iframe documents.
    // Use the page's native print flow there so the browser can open its print UI.
    if (isTouchDevice()) {
      window.print();
      return true;
    }

    const targetElement = document.getElementById(elementId);
    if (!targetElement) {
      console.warn(`Print target element #${elementId} not found. Falling back to window.print()`);
      window.print();
      return false;
    }

    const activeSchool = getActiveSchoolConfig();
    const title = documentTitle || `${activeSchool.schoolName} - Official Academic Document`;

    return printMarkupInIsolatedFrame({
      documentTitle: escapeHtml(title),
      headStyles: `${collectAppStyles()}\n<style>${buildActiveSchoolPrintThemeCss()}\n${standardPrintCss(elementId)}</style>`,
      bodyMarkup: `<div id="${elementId}" class="bg-white text-slate-900 p-0 m-0">${targetElement.innerHTML}</div>`
    });
  } catch (e) {
    console.error('Print element error, falling back to native print:', e);
    window.print();
    return false;
  }
}

/**
 * Prints a report card sheet on an exact A4 page. The sheet carries its own scoped
 * styles, so the page is printed edge-to-edge and the design controls its own margins.
 */
export function printReportCardDirectly(elementId: string, documentTitle?: string): boolean {
  try {
    if (isTouchDevice()) {
      window.print();
      return true;
    }

    const targetElement = document.getElementById(elementId);
    if (!targetElement) {
      console.warn(`Report card element #${elementId} not found. Falling back to window.print()`);
      window.print();
      return false;
    }

    return printMarkupInIsolatedFrame({
      documentTitle: escapeHtml(documentTitle || 'Report Card'),
      headStyles: `${collectAppStyles()}\n<style>${buildActiveSchoolPrintThemeCss()}\n${REPORT_CARD_PAGE_CSS}</style>`,
      bodyMarkup: targetElement.outerHTML
    });
  } catch (e) {
    console.error('Report card print error, falling back to native print:', e);
    window.print();
    return false;
  }
}
