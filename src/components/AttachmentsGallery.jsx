import { FileText } from 'lucide-react';
import { useLang } from '@/lib/LanguageContext';
import { isPdfUrl, parseAttachments } from '@/utils/attachments';

export default function AttachmentsGallery({ value, label }) {
  const { lang } = useLang();
  const isAr = lang === 'ar';
  const urls = parseAttachments(value);
  if (!urls.length) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground font-medium">
        {label || (isAr ? 'المرفقات' : 'Attachments')}{urls.length > 1 ? ` (${urls.length})` : ''}
      </p>
      <div className="space-y-2">
        {urls.map((url, i) => isPdfUrl(url) ? (
          <a key={url} href={url} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-3 p-3 rounded-lg border border-border bg-muted hover:opacity-90">
            <FileText size={24} style={{ color: '#C9A84C' }} />
            <span className="text-sm font-medium underline" style={{ color: '#1B2B4B' }}>
              {isAr ? `عرض ملف PDF${urls.length > 1 ? ` ${i + 1}` : ''}` : `View PDF${urls.length > 1 ? ` ${i + 1}` : ''}`}
            </span>
          </a>
        ) : (
          <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="block rounded-lg border border-border overflow-hidden bg-muted">
            <img src={url} alt={isAr ? `مرفق ${i + 1}` : `Attachment ${i + 1}`} className="w-full max-h-80 object-contain p-2" />
          </a>
        ))}
      </div>
    </div>
  );
}
