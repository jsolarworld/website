import { createHash } from "node:crypto";
import { IMAGE_FORMATS } from "./media";

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

/** Parse CLOUDINARY_URL (cloudinary://API_KEY:API_SECRET@CLOUD_NAME). */
export function parseCloudinaryUrl(url: string | undefined): CloudinaryConfig | null {
  const m = /^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/.exec(url ?? "");
  return m ? { apiKey: m[1], apiSecret: m[2], cloudName: m[3] } : null;
}

/** Cloudinary's signature: sort params by name, join as k=v with &, append the secret, SHA-1. */
export function signParams(params: Record<string, string | number>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

export const UPLOAD_FOLDER = "j-solar-world/products";
export const ALLOWED_FORMATS = IMAGE_FORMATS;

export const PROOF_FOLDER = "j-solar-world/proofs";
/** Transfer receipts: screenshots, phone photos (iPhones save HEIC) and the PDFs many bank apps share. */
export const RECEIPT_FORMATS = "jpg,jpeg,png,webp,heic,heif,pdf";

/**
 * A receipt as a picture anyone can open: a PDF's first page and a HEIC photo are delivered as JPG by Cloudinary
 * (an original PDF may be blocked by the account's "PDF delivery" security setting; the JPG of its page is not).
 */
export function receiptPreviewUrl(url: string): string {
  if (/\.pdf$/i.test(url)) return url.replace("/image/upload/", "/image/upload/pg_1/").replace(/\.pdf$/i, ".jpg");
  if (/\.(heic|heif)$/i.test(url)) return url.replace(/\.(heic|heif)$/i, ".jpg");
  return url;
}

/** Upload one file from the server (used for transfer receipts, so no public signing endpoint is needed). */
export async function uploadImageFromServer(file: Blob, filename: string, folder: string, formats: string = ALLOWED_FORMATS): Promise<string> {
  const cfg = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
  if (!cfg) throw new Error("Image uploads are not configured");
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { allowed_formats: formats, folder, timestamp };
  const body = new FormData();
  body.set("file", file, filename);
  body.set("api_key", cfg.apiKey);
  body.set("timestamp", String(timestamp));
  body.set("signature", signParams(params, cfg.apiSecret));
  body.set("folder", folder);
  body.set("allowed_formats", formats);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/upload`, { method: "POST", body });
  const json = (await res.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null;
  if (!res.ok || !json?.secure_url) throw new Error(json?.error?.message ?? "Upload failed");
  return json.secure_url;
}
