import { getSupabaseClient } from "./supabase";

export const COURSE_ASSETS_BUCKET = "course-assets";

export function isBase64DataUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed.toLowerCase().startsWith("data:")) return false;
  return /^data:[^;,\s]*(?:;[^,\s]*)*;base64,/i.test(trimmed) || trimmed.length > 256;
}

export function sanitizeStorageFileName(fileName: string): string {
  const trimmed = (fileName || "").trim();
  const lastDot = trimmed.lastIndexOf(".");
  const rawStem = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const rawExt = lastDot > 0 ? trimmed.slice(lastDot + 1) : "";

  const safeStem = rawStem
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);

  const safeExt = rawExt
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 12);

  const finalStem = safeStem || "asset";
  return safeExt ? `${finalStem}.${safeExt}` : finalStem;
}

export function buildCourseAssetPath(
  folder: string,
  fileName: string,
  timestamp = Date.now()
): string {
  const safeFolder = (folder || "lessons")
    .trim()
    .replace(/[^a-zA-Z0-9/_-]+/g, "")
    .replace(/^\/+|\/+$/g, "") || "lessons";
  const safeFile = sanitizeStorageFileName(fileName);
  return `${safeFolder}/${timestamp}_${safeFile}`;
}

export interface UploadCourseAssetOptions {
  folder?: string;
  onProgress?: (percent: number) => void;
}

export async function uploadCourseAssetToSupabase(
  file: File | Blob,
  options?: UploadCourseAssetOptions
): Promise<{ url: string; path: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("اتصال به سرویس ذخیره‌سازی Supabase برقرار نیست.");
  }

  const fileName =
    file instanceof File && file.name
      ? file.name
      : `upload_${Date.now()}.${file.type?.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "bin"}`;
  const filePath = buildCourseAssetPath(options?.folder ?? "lessons", fileName);

  options?.onProgress?.(20);

  const uploadTimer =
    typeof window !== "undefined"
      ? window.setInterval(() => {
          options?.onProgress?.(60);
        }, 350)
      : null;

  try {
    const { error: uploadError } = await supabase.storage
      .from(COURSE_ASSETS_BUCKET)
      .upload(filePath, file, {
        upsert: true,
        contentType: file.type || undefined,
      });

    if (uploadError) {
      throw new Error(
        `آپلود فایل در فضای ابری ناموفق بود: ${uploadError.message}`
      );
    }

    options?.onProgress?.(85);

    const { data: publicUrlData } = supabase.storage
      .from(COURSE_ASSETS_BUCKET)
      .getPublicUrl(filePath);

    const publicUrl = publicUrlData?.publicUrl?.trim() || "";
    if (!publicUrl || isBase64DataUrl(publicUrl)) {
      throw new Error("دریافت آدرس عمومی فایل از Supabase Storage ناموفق بود.");
    }

    options?.onProgress?.(100);
    return { url: publicUrl, path: filePath };
  } finally {
    if (uploadTimer !== null && typeof window !== "undefined") {
      window.clearInterval(uploadTimer);
    }
  }
}
