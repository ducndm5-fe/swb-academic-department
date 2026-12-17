import { ExamEvidenceEmailItem, ExamEvidenceScreenshot } from '../../types/examEvidence';

function decodeBase64Utf8(b64: string): string {
  try {
    const clean = b64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return b64;
  }
}

function decodeQuotedPrintable(input: string): string {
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
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
  } catch {
    return softFixed;
  }
}

/**
 * Decodes RFC 2047 MIME encoded-word headers like =?UTF-8?B?...?= or =?UTF-8?Q?...?=
 */
export function decodeMimeHeaderValue(raw: string): string {
  if (!raw) return '';
  const collapsed = raw.replace(/\r?\n[ \t]+/g, ' ').trim();
  return collapsed
    .replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, _charset, enc, payload) => {
      const mode = String(enc).toUpperCase();
      if (mode === 'B') {
        return decodeBase64Utf8(payload);
      }
      if (mode === 'Q') {
        return decodeQuotedPrintable(payload.replace(/_/g, ' '));
      }
      return payload;
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function looksLikeEmlText(text: string): boolean {
  const sample = text.slice(0, 3000);
  return (
    /^(From|Subject|Date|MIME-Version|Received|Return-Path|To|Message-ID):/im.test(sample) &&
    (sample.includes('\n') || sample.includes(': '))
  );
}

/**
 * Parses an RFC 5322 / Outlook .eml text into metadata + readable body preview.
 */
export function parseEmlText(
  rawText: string,
  fileName = 'pasted-email.eml',
  fileType: ExamEvidenceEmailItem['fileType'] = 'eml'
): ExamEvidenceEmailItem {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const splitIdx = normalized.indexOf('\n\n');
  const headerBlock = splitIdx >= 0 ? normalized.slice(0, splitIdx) : normalized;
  const bodyBlock = splitIdx >= 0 ? normalized.slice(splitIdx + 2) : '';

  // Unfold multiline headers
  const unfoldedHeaders = headerBlock.replace(/\n[ \t]+/g, ' ');
  const getHeader = (name: string): string => {
    const regex = new RegExp(`^${name}:\\s*(.+)$`, 'im');
    const match = unfoldedHeaders.match(regex);
    return match ? decodeMimeHeaderValue(match[1]) : '';
  };

  const subject = getHeader('Subject') || fileName.replace(/\.(eml|msg)$/i, '');
  const from = getHeader('From');
  const to = getHeader('To');
  const date = getHeader('Date');
  const transferEncoding = getHeader('Content-Transfer-Encoding').toLowerCase();
  const contentType = getHeader('Content-Type');

  let bodyPreview = '';
  const boundaryMatch = contentType.match(/boundary="?([^";\s]+)"?/i);

  if (boundaryMatch && bodyBlock) {
    const boundary = boundaryMatch[1];
    const parts = bodyBlock.split(`--${boundary}`);
    let plainCandidate = '';
    let htmlCandidate = '';

    for (const part of parts) {
      const pIdx = part.indexOf('\n\n');
      if (pIdx < 0) continue;
      const pHeader = part.slice(0, pIdx).toLowerCase();
      const pBody = part.slice(pIdx + 2).replace(/\n--$/, '').trim();
      const isBase64 = pHeader.includes('content-transfer-encoding: base64');
      const isQp = pHeader.includes('content-transfer-encoding: quoted-printable');

      const decodePart = (txt: string) =>
        isBase64 ? decodeBase64Utf8(txt) : isQp ? decodeQuotedPrintable(txt) : txt;

      if (pHeader.includes('text/plain') && !plainCandidate) {
        plainCandidate = decodePart(pBody);
      } else if (pHeader.includes('text/html') && !htmlCandidate) {
        htmlCandidate = stripHtmlTags(decodePart(pBody));
      }
    }

    bodyPreview = (plainCandidate || htmlCandidate).trim();
  } else if (bodyBlock) {
    let decoded = bodyBlock;
    if (transferEncoding.includes('base64')) {
      decoded = decodeBase64Utf8(bodyBlock);
    } else if (transferEncoding.includes('quoted-printable')) {
      decoded = decodeQuotedPrintable(bodyBlock);
    }
    bodyPreview = contentType.toLowerCase().includes('text/html')
      ? stripHtmlTags(decoded)
      : decoded.trim();
  }

  return {
    id: `eml_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    fileType,
    subject,
    from,
    to,
    date,
    bodyPreview: bodyPreview.slice(0, 4000),
    rawContent: rawText,
    addedAt: new Date().toISOString(),
  };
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
