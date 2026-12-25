import React, { useEffect, useState } from "react";
import { Check, Copy, Database, X } from "lucide-react";
import { toast } from "sonner";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import { getAdminDictionary } from "../../lib/adminI18n";
import {
  CODEACADEMY_FULL_SUPABASE_SQL,
  type SupabaseSyncStatus,
} from "../../lib/supabaseAdminSync";

interface AdminSqlModalProps {
  open: boolean;
  onClose: () => void;
  status: SupabaseSyncStatus;
}

export function AdminSqlModal({ open, onClose, status }: AdminSqlModalProps) {
  const { language } = useUserPreferences();
  const t = getAdminDictionary(language);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const hasMissingTables = status.missingTables.length > 0;

  const handleCopy = () => {
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(CODEACADEMY_FULL_SUPABASE_SQL)
        .then(() => {
          toast.success(t.sidebar.sqlCopiedToast);
        })
        .catch(() => {
          toast.info(t.sqlModal.title);
        });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--adm-overlay)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-sql-modal-title"
      data-testid="admin-sql-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-4xl overflow-hidden rounded-2xl border flex flex-col max-h-[88vh]"
        style={{
          backgroundColor: "var(--adm-bg-surface)",
          borderColor: "var(--adm-border-strong)",
          boxShadow: "var(--adm-shadow-modal)",
        }}
      >
        <div
          className="flex items-center justify-between gap-4 border-b px-5 py-4"
          style={{ borderColor: "var(--adm-border)" }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
              style={{
                backgroundColor: "var(--adm-success-soft)",
                borderColor: "var(--adm-success-border)",
                color: "var(--adm-success-text)",
              }}
            >
              <Database className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="admin-sql-modal-title"
                className="text-sm font-black truncate"
                style={{ color: "var(--adm-text-primary)" }}
              >
                {t.sqlModal.title}
              </h2>
              <p
                className="text-[11px] flex flex-wrap items-center gap-2 mt-0.5"
                style={{ color: "var(--adm-text-muted)" }}
              >
                <span>{t.sqlModal.connectedProject}</span>
                <span
                  dir="ltr"
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold adm-badge-success"
                >
                  mmimselnvkdbwjyziehj
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              data-testid="sql-modal-copy-btn"
              className="adm-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>{t.sqlModal.copied}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>{t.sqlModal.copyBtn}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.sqlModal.closeAria}
              className="adm-btn-secondary flex h-9 w-9 items-center justify-center rounded-xl"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-3 overflow-y-auto">
          <p
            className="text-xs leading-relaxed"
            style={{ color: "var(--adm-text-secondary)" }}
          >
            {t.sqlModal.desc}
          </p>

          {hasMissingTables && (
            <div className="rounded-xl px-3.5 py-2.5 text-xs adm-badge-warning">
              {t.sqlModal.missingPrefix}{" "}
              <span dir="ltr" className="font-mono font-bold">
                {status.missingTables.join(", ")}
              </span>{" "}
              {t.sqlModal.missingSuffix}
            </div>
          )}

          <div
            className="overflow-hidden rounded-xl border"
            style={{
              borderColor: "var(--adm-border-strong)",
              backgroundColor: "var(--adm-code-bg)",
            }}
          >
            <pre
              dir="ltr"
              className="max-h-[55vh] overflow-auto p-4 font-mono text-[11px] leading-relaxed"
              style={{ color: "var(--adm-code-text)" }}
            >
              {CODEACADEMY_FULL_SUPABASE_SQL}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
