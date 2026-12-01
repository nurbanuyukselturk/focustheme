import React from 'react';
import { Copy, FileCheck2, X } from 'lucide-react';

interface ExportModalProps {
  open: boolean;
  exportText: string;
  onClose: () => void;
  onCopy: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  exportText,
  onClose,
  onCopy,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-lagoon/45 backdrop-blur-xs p-4">
      <div className="bg-cardwhite rounded-[22px] max-w-lg w-full p-6 shadow-2xl border border-lagoon/10">
        <div className="flex items-center justify-between pb-3 border-b border-lagoon/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blush/60 text-lagoon flex items-center justify-center">
              <FileCheck2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-lagoon">
                Ajandaya Yapıştırılabilir Liste
              </h3>
              <p className="text-xs text-lagoon/65">
                Notion, Google Keep veya fiziksel ajandana doğrudan aktar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-vanilla text-lagoon/70 cursor-pointer"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="my-4">
          <textarea
            readOnly
            rows={11}
            value={exportText}
            className="w-full p-3.5 rounded-2xl bg-vanilla/80 border border-lagoon/15 text-xs font-mono text-lagoon leading-relaxed focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-vanilla text-lagoon text-xs font-semibold hover:bg-lagoon/10 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            Kapat
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="px-4 py-2 rounded-xl bg-lagoon text-vanilla text-xs font-display font-bold flex items-center gap-2 hover:bg-lagoon/90 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5 text-blush" />
            <span>Metni Panoya Kopyala</span>
          </button>
        </div>
      </div>
    </div>
  );
};
