import { ExamEvidenceEmailItem, ExamEvidenceScreenshot } from '../../types/examEvidence';

function decodeBytesWithCharset(bytes: Uint8Array, charset?: string): string {
  const norm = (charset || 'utf-8').trim().toLowerCase();
  try {
    return new TextDecoder(norm, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

function decodeBase64ToText(b64: string, charset?: string): string {
  try {
    const clean = b64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return decodeBytesWithCharset(bytes, charset);
  } catch {
    return b64;
  }
}

function decodeQuotedPrintable(input: string, charset?: string): string {
  const softFixed = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < softFixed.length; i++) {
    if (softFixed[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(softFixed.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(softFixed.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = softFixed.charCodeAt(i);
      if (code < 128) {
        bytes.push(code);
      } else {
        const encoded = new TextEncoder().encode(softFixed[i]);
        encoded.forEach((b) => bytes.push(b));
      }
    }
  }
  return decodeBytesWithCharset(new Uint8Array(bytes), charset);
}

/**
 * Decodes RFC 2047 MIME encoded-word headers like =?UTF-8?B?...?= or =?UTF-8?Q?...?=
 */
export function decodeMimeHeaderValue(raw: string): string {
  if (!raw) return '';
  const collapsed = raw
    .replace(/\r?\n[ \t]+/g, ' ')
    .replace(/(\?=)\s+(=\?)/g, '$1$2')
    .trim();
  return collapsed
    .replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, charset, enc, payload) => {
      const mode = String(enc).toUpperCase();
      if (mode === 'B') {
        return decodeBase64ToText(payload, String(charset));
      }
      if (mode === 'Q') {
        return decodeQuotedPrintable(payload.replace(/_/g, ' '), String(charset));
      }
      return payload;
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function stripHtmlTags(html: string): string {
  const cleaned = html
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/(td|th)>/gi, '  ')
    .replace(/<[^>]+>/g, '');

  return decodeHtmlEntities(cleaned)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractHeaderFromBlock(headerBlock: string, name: string): string {
  const unfolded = headerBlock.replace(/\n[ \t]+/g, ' ');
  const regex = new RegExp(`^${name}:\\s*(.+)$`, 'im');
  const match = unfolded.match(regex);
  return match ? decodeMimeHeaderValue(match[1]) : '';
}

function extractCharset(contentType: string): string {
  const match = contentType.match(/charset="?([^";\s]+)"?/i);
  return match ? match[1] : 'utf-8';
}

function extractBoundary(contentType: string): string | null {
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  return match ? (match[1] || match[2] || '').trim() || null : null;
}

function splitHeaderAndBody(rawPart: string): { headerBlock: string; bodyBlock: string } {
  const normalized = rawPart.replace(/^\n+/, '');
  const splitIdx = normalized.indexOf('\n\n');
  if (splitIdx < 0) return { headerBlock: normalized, bodyBlock: '' };
  return {
    headerBlock: normalized.slice(0, splitIdx),
    bodyBlock: normalized.slice(splitIdx + 2),
  };
}

function decodeMimeEntity(
  headerBlock: string,
  bodyBlock: string,
  depth = 0
): { plain: string; html: string } {
  if (depth > 8 || !bodyBlock) return { plain: '', html: '' };

  const contentType = extractHeaderFromBlock(headerBlock, 'Content-Type');
  const contentTypeLower = contentType.toLowerCase();
  const transferEncoding = extractHeaderFromBlock(
    headerBlock,
    'Content-Transfer-Encoding'
  ).toLowerCase();
  const disposition = extractHeaderFromBlock(headerBlock, 'Content-Disposition').toLowerCase();

  // Skip explicit file attachments & non-text inline binaries
  if (disposition.startsWith('attachment')) {
    return { plain: '', html: '' };
  }

  const boundary = extractBoundary(contentType);
  if (contentTypeLower.includes('multipart/') && boundary) {
    const marker = `--${boundary}`;
    const segments = bodyBlock.split(marker);
    let plain = '';
    let html = '';

    for (let i = 1; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || seg.startsWith('--')) continue;
      const trimmedSeg = seg.replace(/^\r?\n/, '').replace(/\r?\n--$/, '').trimEnd();
      if (!trimmedSeg) continue;
      const { headerBlock: pHeader, bodyBlock: pBody } = splitHeaderAndBody(trimmedSeg);
      const res = decodeMimeEntity(pHeader, pBody, depth + 1);
      if (!plain && res.plain) plain = res.plain;
      if (!html && res.html) html = res.html;
      if (plain && html) break;
    }

    return { plain, html };
  }

  if (
    contentTypeLower.startsWith('image/') ||
    contentTypeLower.startsWith('application/') ||
    contentTypeLower.startsWith('audio/') ||
    contentTypeLower.startsWith('video/')
  ) {
    return { plain: '', html: '' };
  }

  const charset = extractCharset(contentType);
  let decoded = bodyBlock;
  if (transferEncoding.includes('base64')) {
    decoded = decodeBase64ToText(bodyBlock, charset);
  } else if (transferEncoding.includes('quoted-printable')) {
    decoded = decodeQuotedPrintable(bodyBlock, charset);
  }

  if (contentTypeLower.includes('text/html')) {
    return { plain: '', html: stripHtmlTags(decoded) };
  }

  // Default to plain text when text/plain or omitted Content-Type
  if (!contentTypeLower || contentTypeLower.includes('text/plain')) {
    return { plain: decoded.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), html: '' };
  }

  return { plain: '', html: '' };
}

export function looksLikeEmlText(text: string): boolean {
  const sample = text.slice(0, 3000);
  return (
    /^(From|Subject|Date|MIME-Version|Received|Return-Path|To|Message-ID):/im.test(sample) &&
    (sample.includes('\n') || sample.includes(': '))
  );
}

/**
 * Parses an RFC 5322 / Outlook .eml text into metadata + readable plain-text body preview.
 */
export function parseEmlText(
  rawText: string,
  fileName = 'pasted-email.eml',
  fileType: ExamEvidenceEmailItem['fileType'] = 'eml'
): ExamEvidenceEmailItem {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const { headerBlock, bodyBlock } = splitHeaderAndBody(normalized);

  const subject =
    extractHeaderFromBlock(headerBlock, 'Subject') || fileName.replace(/\.(eml|msg)$/i, '');
  const from = extractHeaderFromBlock(headerBlock, 'From');
  const to = extractHeaderFromBlock(headerBlock, 'To');
  const date = extractHeaderFromBlock(headerBlock, 'Date');

  const extracted = decodeMimeEntity(headerBlock, bodyBlock);
  const bodyPreview = (extracted.plain || extracted.html).trim();

  return {
    id: `eml_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    fileType,
    subject,
    from,
    to,
    date,
    bodyPreview: bodyPreview.slice(0, 12000),
    rawContent: rawText,
    addedAt: new Date().toISOString(),
  };
}

/**
 * Returns a clean plain-text preview for any saved .eml/.msg evidence item,
 * re-parsing rawContent recursively if needed (e.g. older saved nested multipart emails).
 */
export function getReadableEmailPlainText(item: ExamEvidenceEmailItem): string {
  if (item.fileType === 'msg') {
    return (
      item.bodyPreview ||
      'File Outlook .msg đã được đính kèm. Bấm Download để mở trực tiếp bằng Microsoft Outlook.'
    );
  }
  if (item.rawContent && !item.rawContent.startsWith('data:')) {
    const reparsed = parseEmlText(item.rawContent, item.fileName, item.fileType);
    if (reparsed.bodyPreview) return reparsed.bodyPreview;
  }
  if (item.bodyPreview && item.bodyPreview.trim()) {
    return item.bodyPreview.trim();
  }
  return '';
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file as text.'));
    reader.readAsText(file);
  });
}

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses pasted/uploaded screenshot blobs so JSONB storage stays fast and crisp.
 */
export async function compressImageBlobToScreenshot(
  blob: Blob,
  fileName = `screenshot_${Date.now()}.png`
): Promise<ExamEvidenceScreenshot> {
  const rawUrl = await readFileAsDataUrl(blob);

  const compressedUrl = await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxWidth = 1600;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const targetW = Math.round(img.width * scale);
      const targetH = Math.round(img.height * scale);

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const out = canvas.toDataURL('image/jpeg', 0.86);
      resolve(out.length < rawUrl.length ? out : rawUrl);
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });

  return {
    id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    dataUrl: compressedUrl,
    addedAt: new Date().toISOString(),
  };
}

export async function parseEmailFileToEvidenceItem(file: File): Promise<ExamEvidenceEmailItem> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.msg')) {
    const dataUrl = await readFileAsDataUrl(file);
    return {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      fileName: file.name,
      fileType: 'msg',
      subject: file.name.replace(/\.msg$/i, ''),
      from: 'Outlook Item (.msg)',
      bodyPreview: 'File Outlook .msg đã được đính kèm. Bấm Download để mở trực tiếp bằng Microsoft Outlook.',
      rawContent: dataUrl,
      addedAt: new Date().toISOString(),
    };
  }

  const text = await readFileAsText(file);
  return parseEmlText(text, file.name, 'eml');
}
