export const BROKER_FILES_BUCKET = "broker-files";

/** Per-file hard cap (must match the bucket file_size_limit in migration 0032). */
export const MAX_DOCUMENT_SIZE_BYTES = 52428800; // 50 MB

export const brokerDocumentCategories = [
  "contract",
  "id_document",
  "rib",
  "company_quote",
  "advice_document",
  "other",
] as const;

export type BrokerDocumentCategory = (typeof brokerDocumentCategories)[number];

export const brokerDocumentCategoryLabels: Record<
  BrokerDocumentCategory,
  string
> = {
  contract: "Contrat",
  id_document: "Pièce d’identité",
  rib: "RIB",
  company_quote: "Devis compagnie",
  advice_document: "Devoir de conseil",
  other: "Autre pièce",
};

export function isBrokerDocumentCategory(
  value: string,
): value is BrokerDocumentCategory {
  return (brokerDocumentCategories as readonly string[]).includes(value);
}

export function documentCategoryLabel(value: string | null | undefined): string {
  if (!value) return brokerDocumentCategoryLabels.other;
  return (
    brokerDocumentCategoryLabels[value as BrokerDocumentCategory] ?? value
  );
}

/** Allowed upload MIME types (enforced server-side when minting upload URLs). */
export const allowedDocumentMimeTypes = new Set<string>([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/heic",
  "image/tiff",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  // Emails glissés depuis Outlook (.msg) ou un fichier .eml — ils passent par
  // la route d'import d'emails, jamais par l'import de document générique.
  "message/rfc822",
  "application/vnd.ms-outlook",
]);

/** Un email enregistré en fichier : .msg (Outlook Windows) ou .eml. */
export function isEmailFileName(name: string): boolean {
  const ext = fileExtension(name);
  return ext === "msg" || ext === "eml";
}

export function isAllowedDocumentMime(mime: string): boolean {
  return allowedDocumentMimeTypes.has(mime);
}

/** MIME par extension : Windows laisse souvent `File.type` vide (HEIC, TIFF…). */
const DOCUMENT_MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
  tif: "image/tiff",
  tiff: "image/tiff",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const documentUploadAccept = Object.keys(DOCUMENT_MIME_BY_EXTENSION)
  .map((ext) => `.${ext}`)
  .join(",");

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/**
 * Le type d'un fichier à importer : celui du navigateur s'il est autorisé,
 * sinon celui de son extension. Un .heic déposé depuis Windows arrive sans
 * type — le refuser pour ça serait absurde.
 */
export function inferDocumentMime(name: string, browserType: string): string {
  if (browserType && isAllowedDocumentMime(browserType)) return browserType;
  return (
    DOCUMENT_MIME_BY_EXTENSION[fileExtension(name)] ||
    browserType ||
    "application/octet-stream"
  );
}

/**
 * Fichiers que le système glisse avec un dossier sans que personne ne les ait
 * choisis (vignettes Windows, index macOS, verrous Office) : écartés sans bruit.
 */
export function isSystemFile(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.startsWith(".") ||
    lower.startsWith("~$") ||
    lower === "thumbs.db" ||
    lower === "desktop.ini"
  );
}

/**
 * Catégorie probable d'après le nom du fichier, pour pré-remplir un import en
 * lot. Prudente : seules les pièces au nom sans ambiguïté sont classées, le
 * reste va en « Autre pièce » — le courtier corrige avant d'importer.
 */
export function guessDocumentCategory(name: string): BrokerDocumentCategory {
  const text = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");
  if (/\b(rib|iban)\b|releve d identite bancaire/.test(text)) return "rib";
  if (
    /\b(cni|passeport|passport)\b|carte (nationale )?d identite|piece d identite|titre de sejour|permis de conduire/.test(
      text,
    )
  ) {
    return "id_document";
  }
  return "other";
}

/** Strips path separators and unsafe characters from a user file name. */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "fichier";
  // NFD + drop combining marks (̀-ͯ) so accents fold to ASCII,
  // then replace anything left outside the safe set.
  const cleaned = base
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  return cleaned.slice(0, 120) || "fichier";
}
