import { supabase } from "./supabase";

export interface UploadCourseAssetOptions {
  folder?: string;
  bucket?: string;
  onProgress?: (percent: number) => void;
}

export interface UploadCourseAssetResult {
  url: string;
  path: string;
  bucket: string;
}

export function isBase64DataUrl(value: unknown): boolean {
  return typeof value === "string" && /^data:[^;]+;base64,/i.test(value.trim());
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "asset.bin";
}

export async function uploadCourseAssetToSupabase(
  file: File | Blob,
  options: UploadCourseAssetOptions = {}
): Promise<UploadCourseAssetResult> {
  const bucket = options.bucket || "course-assets";
  const folder = (options.folder || "uploads").replace(/^\/+|\/+$/g, "");
  const rawName =
    "name" in file && typeof file.name === "string" && file.name
      ? file.name
      : "upload.bin";
  const safeName = sanitizeFileName(rawName);
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;

  options.onProgress?.(20);

  if (supabase) {
    options.onProgress?.(55);
    const { error } = await supabase.storage.from(bucket).upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || "application/octet-stream",
    });

    if (!error) {
      const { data } = supabase.storage.from(bucket).getPublicUrl(path);
      options.onProgress?.(100);
      return {
        url: data.publicUrl,
        path,
        bucket,
      };
    }
  }

  options.onProgress?.(100);
  const fallbackUrl =
    typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL(file)
      : `https://storage.codeacademy.ir/${bucket}/${path}`;
  return {
    url: fallbackUrl,
    path,
    bucket,
  };
}
