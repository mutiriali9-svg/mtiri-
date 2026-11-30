import { useState } from 'react';
import { FileText, Loader2, Plus, X } from 'lucide-react';
import { uploadFile } from '@/api/base44Client';
import { useLang } from '@/lib/LanguageContext';
import { useToast } from '@/components/ui/use-toast';
import { isPdfUrl, packAttachments, parseAttachments } from '@/utils/attachments';

export default function AttachmentsField({ value, onChange, onUploadingChange, kind = 'proof', disabled = false }) {
  const { lang } = useLang();
  const isAr = lang === 'ar';
  const { toast } = useToast();
  const [uploading, setUploading] = useState(0);
  const urls = parseAttachments(value);

  const setBusy = (n) => {
    setUploading(n);
    onUploadingChange?.(n > 0);
  };

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setBusy(files.length);
    const added = [];
    for (const file of files) {
      try {
        const result = await uploadFile(file, kind);
        added.push(result.file_url);
      } catch {
        toast({ description: isAr ? 'تعذّر رفع أحد الملفات، يرجى المحاولة مجدداً' : 'A file could not be uploaded. Please try again.', variant: 'destructive' });
      }
    }
    setBusy(0);
    if (added.length) onChange(packAttachments([...parseAttachments(value), ...added]));
  };

  const remove = (url) => onChange(packAttachments(urls.filter(u => u !== url)));

  return (
    <div className="flex flex-wrap gap-2">
      {urls.map((url, i) => (
        <div key={url} className="relative w-20 h-20 rounded-lg border border-border overflow-hidden bg-muted">
          <a href={url} target="_blank" rel="noopener noreferrer" className="block w-full h-full">
            {isPdfUrl(url) ? (
              <span className="w-full h-full flex flex-col items-center justify-center gap-1 text-[10px] font-semibold" style={{ color: '#1B2B4B' }}>
                <FileText size={22} style={{ color: '#C9A84C' }} />PDF
              </span>
            ) : (
              <img src={url} alt={isAr ? `مرفق ${i + 1}` : `Attachment ${i + 1}`} className="w-full h-full object-cover" />
            )}
          </a>
          {!disabled && (
            <button type="button" onClick={() => remove(url)}
              aria-label={isAr ? 'حذف المرفق' : 'Remove attachment'}
              className="absolute top-1 end-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80">
              <X size={11} />
            </button>
          )}
        </div>
      ))}
      {uploading > 0 && Array.from({ length: uploading }, (_, i) => (
        <div key={`up-${i}`} className="w-20 h-20 rounded-lg border border-dashed border-border flex items-center justify-center">
          <Loader2 size={20} className="animate-spin" style={{ color: '#C9A84C' }} />
        </div>
      ))}
      {!disabled && (
        <label className={`w-20 h-20 rounded-lg border-2 border-dashed border-border flex flex-col items-center justify-center gap-1 text-[10px] text-muted-foreground transition-colors ${uploading ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-amber-400 hover:bg-amber-50/40'}`}>
          <input type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={handleFiles} disabled={uploading > 0} />
          <Plus size={20} style={{ color: '#C9A84C' }} />
          {urls.length ? (isAr ? 'إضافة' : 'Add') : (isAr ? 'صورة أو PDF' : 'Image or PDF')}
        </label>
      )}
    </div>
  );
}
