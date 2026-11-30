export function parseAttachments(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  const text = String(value || '').trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const list = JSON.parse(text);
      if (Array.isArray(list)) return list.filter(u => typeof u === 'string' && u);
    } catch { /* plain link */ }
  }
  return [text];
}

export function packAttachments(list) {
  const urls = (list || []).filter(Boolean);
  if (!urls.length) return '';
  if (urls.length === 1) return urls[0];
  return JSON.stringify(urls);
}

export const isPdfUrl = (url) => /\.pdf($|\?)/i.test(String(url || ''));

export const firstAttachment = (value) => parseAttachments(value)[0] || '';
