import {
  BROKER_FILES_BUCKET,
  inferDocumentMime,
  isAllowedDocumentMime,
  MAX_DOCUMENT_SIZE_BYTES,
} from "@/lib/broker/documents";
import { formatBytes } from "@/lib/broker/storage";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { BrokerDocumentRow } from "@/types/database";

export type UploadResult =
  | { ok: true; document: BrokerDocumentRow }
  /** `reason` : le code serveur quand il y en a un (ex. storage_quota_exceeded). */
  | { ok: false; message: string; reason?: string };

/**
 * Client-side three-step upload: request a signed URL (quota enforced server
 * side), upload straight to Supabase Storage, then confirm to record the
 * document and update storage accounting. Shared by the GED and the quote
 * importer.
 */
export async function uploadBrokerDocument(
  clientId: string,
  file: File,
  category: string,
  /** Libellé affiché dans le dossier ; le nom du fichier par défaut. */
  title?: string,
): Promise<UploadResult> {
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return {
      ok: false,
      message: `Fichier trop volumineux (max ${formatBytes(MAX_DOCUMENT_SIZE_BYTES)}).`,
    };
  }
  const mime = inferDocumentMime(file.name, file.type);
  if (!isAllowedDocumentMime(mime)) {
    return {
      ok: false,
      message: "Type de fichier non autorisé (PDF, images, Word, Excel).",
    };
  }

  const urlRes = await fetch(
    `/api/broker/clients/${clientId}/documents/upload-url`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: file.name,
        sizeBytes: file.size,
        mimeType: mime,
        category,
      }),
    },
  );
  const urlData = (await urlRes.json().catch(() => null)) as
    | { success: true; path: string; token: string; bucket: string }
    | { success: false; message?: string; reason?: string }
    | null;

  if (!urlRes.ok || !urlData?.success) {
    return {
      ok: false,
      message:
        (urlData && "message" in urlData && urlData.message) ||
        "Import impossible.",
      reason: (urlData && "reason" in urlData && urlData.reason) || undefined,
    };
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return { ok: false, message: "Service indisponible." };
  }

  const { error: uploadError } = await supabase.storage
    .from(urlData.bucket || BROKER_FILES_BUCKET)
    .uploadToSignedUrl(urlData.path, urlData.token, file, {
      contentType: mime,
    });

  if (uploadError) {
    return { ok: false, message: "Envoi du fichier interrompu." };
  }

  const confirmRes = await fetch(`/api/broker/clients/${clientId}/documents`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: urlData.path,
      title: (title?.trim() || file.name).slice(0, 255),
      fileName: file.name,
      mimeType: mime,
      sizeBytes: file.size,
      category,
    }),
  });
  const confirmData = (await confirmRes.json().catch(() => null)) as
    | { success: true; document: BrokerDocumentRow }
    | { success: false; message?: string }
    | null;

  if (!confirmRes.ok || !confirmData?.success) {
    return {
      ok: false,
      message:
        (confirmData && "message" in confirmData && confirmData.message) ||
        "Enregistrement impossible.",
    };
  }

  return { ok: true, document: confirmData.document };
}


/**
 * Signale à la carte « Emails du dossier » qu'un email vient d'y être rangé :
 * elle charge sa liste elle-même et ne voit pas un router.refresh().
 */
export const DOSSIER_EMAILS_CHANGED_EVENT = "courtier:dossier-emails-changed";

export type EmailImportResult =
  | { ok: true; subject: string }
  | { ok: false; message: string; reason?: string };

/**
 * Range un email enregistré en fichier — glissé depuis Outlook pour Windows
 * (.msg) ou déposé en .eml — dans un dossier : envoyé dans le Storage comme
 * n'importe quel document, puis lu côté serveur et listé avec les emails du
 * dossier.
 */
export async function importEmailFile(
  clientId: string,
  file: File,
): Promise<EmailImportResult> {
  const lower = file.name.toLowerCase();
  const mime = lower.endsWith(".msg")
    ? "application/vnd.ms-outlook"
    : lower.endsWith(".eml")
      ? "message/rfc822"
      : null;
  if (!mime) {
    return { ok: false, message: "Seuls les emails (.eml, .msg) sont acceptés ici." };
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return {
      ok: false,
      message: `Email trop volumineux (max ${formatBytes(MAX_DOCUMENT_SIZE_BYTES)}).`,
    };
  }

  const urlRes = await fetch(
    `/api/broker/clients/${clientId}/documents/upload-url`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: file.name,
        sizeBytes: file.size,
        mimeType: mime,
        category: "other",
      }),
    },
  ).catch(() => null);
  const urlData = (await urlRes?.json().catch(() => null)) as
    | { success: true; path: string; token: string; bucket: string }
    | { success: false; message?: string; reason?: string }
    | null;
  if (!urlRes?.ok || !urlData?.success) {
    return {
      ok: false,
      message:
        (urlData && "message" in urlData && urlData.message) || "Import impossible.",
      reason: (urlData && "reason" in urlData && urlData.reason) || undefined,
    };
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, message: "Service indisponible." };
  const { error: uploadError } = await supabase.storage
    .from(urlData.bucket || BROKER_FILES_BUCKET)
    .uploadToSignedUrl(urlData.path, urlData.token, file, { contentType: mime });
  if (uploadError) return { ok: false, message: "Envoi du fichier interrompu." };

  const res = await fetch(`/api/broker/clients/${clientId}/emails/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: urlData.path, fileName: file.name }),
  }).catch(() => null);
  const data = (await res?.json().catch(() => null)) as
    | { success: true; subject: string }
    | { success: false; message?: string; reason?: string }
    | null;
  if (!res?.ok || !data?.success) {
    return {
      ok: false,
      message: (data && "message" in data && data.message) || "Import impossible.",
      reason: (data && "reason" in data && data.reason) || undefined,
    };
  }
  return { ok: true, subject: data.subject };
}
