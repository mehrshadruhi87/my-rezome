import React, { useState } from "react";
import { apiRequest } from "../../lib/api";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import {
  formatAdminNumber,
  getAdminDictionary,
} from "../../lib/adminI18n";
import type { CategoryItem } from "../../types";
import { toast } from "sonner";
import { Edit3, FolderTree, Plus, Save, Trash2, X } from "lucide-react";

const ICON_OPTIONS = [
  { value: "Layout", labelFa: "فرانت‌اند (Layout)", labelEn: "Frontend (Layout)" },
  { value: "Server", labelFa: "بک‌اند (Server)", labelEn: "Backend (Server)" },
  {
    value: "BrainCircuit",
    labelFa: "هوش مصنوعی (BrainCircuit)",
    labelEn: "AI & Data (BrainCircuit)",
  },
  {
    value: "ShieldCheck",
    labelFa: "امنیت (ShieldCheck)",
    labelEn: "Security (ShieldCheck)",
  },
  {
    value: "Smartphone",
    labelFa: "موبایل (Smartphone)",
    labelEn: "Mobile (Smartphone)",
  },
  { value: "CloudCog", labelFa: "دواپس (CloudCog)", labelEn: "DevOps (CloudCog)" },
  {
    value: "Palette",
    labelFa: "طراحی UI/UX و فیگما (Palette)",
    labelEn: "UI/UX & Figma (Palette)",
  },
  {
    value: "Globe",
    labelFa: "وردپرس و وب (Globe)",
    labelEn: "WordPress & Web (Globe)",
  },
  {
    value: "Terminal",
    labelFa: "عمومی / ترمینال (Terminal)",
    labelEn: "General / Terminal",
  },
];

interface AdminDepartmentsTabProps {
  categories: CategoryItem[];
  onRefresh: () => Promise<void>;
}

export function AdminDepartmentsTab({
  categories,
  onRefresh,
}: AdminDepartmentsTabProps) {
  const { language } = useUserPreferences();
  const t = getAdminDictionary(language).departments;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("Palette");
  const [submitting, setSubmitting] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setSlug("");
    setDescription("");
    setIcon("Palette");
  };

  const startEdit = (cat: CategoryItem) => {
    setEditingId(cat.id);
    setName(cat.name);
    setSlug(cat.slug);
    setDescription(cat.description || "");
    setIcon(cat.icon || "Terminal");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      if (editingId) {
        await apiRequest(`/api/admin/categories/${editingId}`, {
          method: "PUT",
          body: JSON.stringify({
            name: name.trim(),
            slug: slug.trim(),
            description: description.trim(),
            icon,
          }),
        });
        toast.success(t.toastUpdated);
      } else {
        await apiRequest("/api/admin/categories", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            slug: slug.trim(),
            description: description.trim(),
            icon,
          }),
        });
        toast.success(t.toastAdded);
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (cat: CategoryItem) => {
    try {
      await apiRequest(`/api/admin/categories/${cat.id}`, { method: "DELETE" });
      if (editingId === cat.id) resetForm();
      toast.success(t.toastDeleted(cat.name));
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 items-start">
      <form onSubmit={handleSubmit} className="adm-card p-5 space-y-4">
        <div
          className="flex items-center justify-between border-b pb-3"
          style={{ borderColor: "var(--adm-border)" }}
        >
          <h2
            className="text-sm font-black flex items-center gap-2"
            style={{ color: "var(--adm-text-primary)" }}
          >
            <FolderTree
              className="h-4 w-4 shrink-0"
              style={{ color: "var(--accent-text)" }}
            />
            <span>{editingId ? t.editTitle : t.addTitle}</span>
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-[11px] font-bold"
              style={{ color: "var(--adm-text-muted)" }}
            >
              <X className="h-3.5 w-3.5" />
              {t.cancel}
            </button>
          )}
        </div>

        <div>
          <label
            htmlFor="dept-name"
            className="block text-xs font-bold mb-1.5"
            style={{ color: "var(--adm-text-secondary)" }}
          >
            {t.nameLabel}
          </label>
          <input
            id="dept-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.namePlaceholder}
            className="adm-input w-full rounded-xl px-3 py-2.5 text-xs"
          />
        </div>

        <div>
          <label
            htmlFor="dept-slug"
            className="block text-xs font-bold mb-1.5"
            style={{ color: "var(--adm-text-secondary)" }}
          >
            {t.slugLabel}
          </label>
          <input
            id="dept-slug"
            type="text"
            dir="ltr"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="ui-ux-figma"
            className="adm-input w-full rounded-xl px-3 py-2.5 text-xs font-mono text-start"
          />
        </div>

        <div>
          <label
            htmlFor="dept-icon"
            className="block text-xs font-bold mb-1.5"
            style={{ color: "var(--adm-text-secondary)" }}
          >
            {t.iconLabel}
          </label>
          <select
            id="dept-icon"
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
            className="adm-input w-full rounded-xl px-3 py-2.5 text-xs"
          >
            {ICON_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {language === "en" ? opt.labelEn : opt.labelFa}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="dept-desc"
            className="block text-xs font-bold mb-1.5"
            style={{ color: "var(--adm-text-secondary)" }}
          >
            {t.descLabel}
          </label>
          <textarea
            id="dept-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.descPlaceholder}
            className="adm-input w-full rounded-xl px-3 py-2.5 text-xs"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="adm-btn-primary flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold disabled:opacity-50"
        >
          {editingId ? (
            <>
              <Save className="h-3.5 w-3.5" />
              <span>{t.saveEdit}</span>
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" />
              <span>{t.submitNew}</span>
            </>
          )}
        </button>
      </form>

      <div className="lg:col-span-2 adm-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs adm-tabular">
            <thead className="adm-table-head">
              <tr>
                <th className="px-5 py-3 text-start font-bold">{t.colName}</th>
                <th className="px-4 py-3 text-start font-bold">{t.colSlug}</th>
                <th className="px-4 py-3 text-start font-bold">{t.colCount}</th>
                <th className="px-5 py-3 text-start font-bold">
                  {t.colActions}
                </th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => (
                <tr key={cat.id} className="adm-table-row">
                  <td className="px-5 py-3.5">
                    <div
                      className="font-bold"
                      style={{ color: "var(--adm-text-primary)" }}
                    >
                      {cat.name}
                    </div>
                    <div
                      className="text-[11px] max-w-xs truncate mt-0.5"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {cat.description}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      dir="ltr"
                      className="inline-flex rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold adm-badge-accent"
                    >
                      {cat.slug}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold adm-badge-neutral whitespace-nowrap">
                      {formatAdminNumber(cat.coursesCount ?? 0, language)}{" "}
                      {t.courseUnit}
                    </span>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={t.editAria(cat.name)}
                        onClick={() => startEdit(cat)}
                        className="adm-btn-secondary flex h-8 w-8 items-center justify-center rounded-lg"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={t.deleteAria(cat.name)}
                        onClick={() => handleDelete(cat)}
                        className="adm-btn-secondary flex h-8 w-8 items-center justify-center rounded-lg"
                        style={{ color: "var(--adm-danger-text)" }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
