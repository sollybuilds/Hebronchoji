// src/utils/bulkPrint.ts

import { isTouchDevice } from './printHelper';

const BODY_PRINT_CLASS = 'printing-report-card';
const CLEANUP_TIMEOUT_MS = 120_000;
const IMAGE_WAIT_TIMEOUT_MS = 10_000;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

function waitForImages(doc: Document, timeoutMs: number): Promise<void> {
  const images = Array.from(doc.images ?? []);
  if (images.length === 0) return Promise.resolve();
  const settled = images.map((img) =>
    img.complete
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        }),
  );
  return Promise.race([
    Promise.all(settled).then(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
  ]);
}

const PAGE_CSS = `
  @page { size: A4 portrait; margin: 0; }
  html, body {
    margin: 0; padding: 0; background: #ffffff;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .bulk-report-page { break-after: page; page-break-after: always; }
  .bulk-report-page:last-child { break-after: auto; page-break-after: auto; }
`;

/** Desktop: clone the rendered sheets into a hidden iframe that carries the
 *  app's own stylesheets, then print from there. QRs are SVG — no canvas work. */
async function printViaIframe(container: HTMLElement, title: string): Promise<void> {
  const headAssets = Array.from(
    document.querySelectorAll('link[rel="stylesheet"], style'),
  )
    .map((node) => node.outerHTML)
    .join('\n');

  const html = `<!doctype html>
<html>
<head>
<base href="${escapeHtml(window.location.href)}" />
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
${headAssets}
<style>${PAGE_CSS}</style>
</head>
<body>${container.innerHTML}</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText =
    'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);

  let cleaned = false;
  let timerId: number | null = null;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    iframe.remove();
  };

  try {
    const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
    if (!doc) throw new Error('This browser blocked the print frame.');
    doc.open();
    doc.write(html);
    doc.close();

    await waitForImages(doc, IMAGE_WAIT_TIMEOUT_MS);

    const win = iframe.contentWindow;
    if (!win) throw new Error('This browser blocked the print frame.');

    win.addEventListener('afterprint', cleanup, { once: true });
    timerId = window.setTimeout(cleanup, CLEANUP_TIMEOUT_MS);
    win.focus();
    win.print();
  } catch (err) {
    cleanup();
    throw err;
  }
}

/** Touch/phone: print the portal container in place. The app's print CSS hides
 *  the main app container while <body> has the "printing-report-card" class. */
async function printInPlace(container: HTMLElement, title: string): Promise<void> {
  const previousDisplay = container.style.display;
  const previousTitle = document.title;

  container.style.display = 'block'; // normal flow, direct child of <body>
  document.body.classList.add(BODY_PRINT_CLASS);
  document.title = title;

  let cleaned = false;
  let timerId: number | null = null;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    document.body.classList.remove(BODY_PRINT_CLASS);
    container.style.display = previousDisplay;
    document.title = previousTitle;
    window.removeEventListener('afterprint', cleanup);
  };

  await nextFrame(); // let layout settle before the print snapshot

  window.addEventListener('afterprint', cleanup);
  timerId = window.setTimeout(cleanup, CLEANUP_TIMEOUT_MS); // some browsers never fire afterprint

  window.print();
}

export async function printBulkReportCards(
  containerId: string,
  title: string,
): Promise<void> {
  const container = document.getElementById(containerId);
  if (!container || container.children.length === 0) {
    throw new Error('Nothing to print — generate the report cards first.');
  }
  if (isTouchDevice()) {
    await printInPlace(container, title);
    return;
  }
  await printViaIframe(container, title);
}
