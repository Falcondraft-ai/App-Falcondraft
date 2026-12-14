"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  Check,
  Download,
  Eye,
  FileText,
  FolderUp,
  Loader2,
  Mail,
  Paperclip,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { DocumentPreviewDialog } from "@/components/broker/document-preview-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  brokerDocumentCategories,
  brokerDocumentCategoryLabels,
  documentCategoryLabel,
  documentUploadAccept,
  fileExtension,
  guessDocumentCategory,
  inferDocumentMime,
  isAllowedDocumentMime,
  isEmailFileName,
  isSystemFile,
  MAX_DOCUMENT_SIZE_BYTES,
  type BrokerDocumentCategory,
} from "@/lib/broker/documents";
import {
  dragHasFiles,
  filesFromInput,
  readDroppedFiles,
  titleFromPath,
  type PickedFile,
} from "@/lib/broker/file-drop";

// Categories that already have a dedicated section in the dossier — excluded
// from the generic document uploader to avoid duplication.
const DEDICATED_CATEGORIES: BrokerDocumentCategory[] = [
  "contract",
  "company_quote",
  "advice_document",
];
const uploadableCategories = brokerDocumentCategories.filter(
  (c) => !DEDICATED_CATEGORIES.includes(c),
);
import { formatBytes } from "@/lib/broker/storage";
import {
  DOSSIER_EMAILS_CHANGED_EVENT,
  importEmailFile,
  uploadBrokerDocument,
} from "@/lib/broker/upload-client";
import { formatDate } from "@/lib/format";
import type { BrokerDocumentRow } from "@/types/database";

/**
 * Au-delà, l'import se fait en plusieurs fois. Redéposer le même dossier
 * ensuite reprend là où on s'est arrêté : ce qui est déjà importé est reconnu
 * et écarté.
 */
const MAX_FILES_PER_IMPORT = 100;

// Attributs non standard du sélecteur de dossier, typés une fois.
const directoryInputProps = {
  webkitdirectory: "",
  directory: "",
} as unknown as React.InputHTMLAttributes<HTMLInputElement>;

type StagedStatus = "ready" | "uploading" | "done" | "error";

type StagedItem = {
  key: string;
  file: File;
  title: string;
  /** Un email (.msg glissé depuis Outlook, .eml) va dans les emails du dossier. */
  kind: "document" | "email";
  category: BrokerDocumentCategory;
  status: StagedStatus;
  error?: string;
};

type SkippedItem = { key: string; name: string; reason: string };

/** Un lot en préparation : ce qui s'importe, ce qui est écarté, ce qui attend. */
type Batch = {
  items: StagedItem[];
  skipped: SkippedItem[];
  /** Fichiers valides au-delà de MAX_FILES_PER_IMPORT. */
  overflow: number;
  /** Le parcours du dossier s'est arrêté avant la fin (dossier énorme). */
  truncated: boolean;
};

function fileKey(picked: PickedFile): string {
  return `${picked.path}:${picked.file.size}:${picked.file.lastModified}`;
}

/**
 * Au-delà, des emails déposés ensemble passent par la liste de vérification :
 * une poignée glissée depuis Outlook se range d'un geste, une archive non.
 */
const MAX_DIRECT_EMAILS = 20;

/** Pourquoi un fichier ne peut pas entrer dans le dossier — null s'il le peut. */
function skipReason(file: File): string | null {
  if (
    !isEmailFileName(file.name) &&
    !isAllowedDocumentMime(inferDocumentMime(file.name, file.type))
  ) {
    return fileExtension(file.name)
      ? "Format non pris en charge"
      : "Fichier sans extension";
  }
  if (file.size === 0) return "Fichier vide";
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return `Plus de ${formatBytes(MAX_DOCUMENT_SIZE_BYTES)}`;
  }
  return null;
}

/**
 * Trie des fichiers déposés dans le lot en cours. Les fichiers système
 * disparaissent sans bruit ; un fichier déjà présent dans le dossier (même nom,
 * même taille) est écarté — redéposer un dossier n'importe que ce qui manque.
 */
function mergeIntoBatch(
  previous: Batch | null,
  picked: PickedFile[],
  existing: BrokerDocumentRow[],
  truncated: boolean,
): Batch {
  const batch: Batch = previous
    ? {
        items: [...previous.items],
        skipped: [...previous.skipped],
        overflow: previous.overflow,
        truncated: previous.truncated || truncated,
      }
    : { items: [], skipped: [], overflow: 0, truncated };

  const known = new Set([
    ...batch.items.map((i) => i.key),
    ...batch.skipped.map((i) => i.key),
  ]);
  const inDossier = new Set(
    existing.map((d) => `${d.file_name}:${d.size_bytes}`),
  );

  for (const entry of picked) {
    const { file } = entry;
    if (isSystemFile(file.name)) continue;
    const key = fileKey(entry);
    if (known.has(key)) continue;
    known.add(key);

    const title = titleFromPath(entry.path);
    const reason = inDossier.has(`${file.name}:${file.size}`)
      ? "Déjà dans le dossier"
      : skipReason(file);
    if (reason) {
      batch.skipped.push({ key, name: title, reason });
      continue;
    }
    if (batch.items.length >= MAX_FILES_PER_IMPORT) {
      batch.overflow += 1;
      continue;
    }
    batch.items.push({
      key,
      file,
      title,
      kind: isEmailFileName(file.name) ? "email" : "document",
      category: guessDocumentCategory(file.name),
      status: "ready",
    });
  }
  return batch;
}

function StagedStatusIcon({ status }: { status: StagedStatus }) {
  const tone =
    status === "done"
      ? {
          background: "var(--status-signed-bg)",
          color: "var(--status-signed-fg)",
          borderColor: "var(--status-signed-bd)",
        }
      : status === "error"
        ? {
            background: "var(--status-error-bg)",
            color: "var(--status-error-fg)",
            borderColor: "var(--status-error-bd)",
          }
        : {
            background: "var(--brand-navy-50)",
            color: "var(--brand-navy-700)",
            borderColor: "var(--border-1)",
          };
  return (
    <span
      className="flex size-8 shrink-0 items-center justify-center rounded-lg border"
      style={tone}
    >
      {status === "uploading" ? (
        <Loader2 className="size-3.5 animate-spin" strokeWidth={2} />
      ) : status === "done" ? (
        <Check className="size-3.5" strokeWidth={2} />
      ) : status === "error" ? (
        <AlertCircle className="size-3.5" strokeWidth={2} />
      ) : (
        <FileText className="size-3.5" strokeWidth={1.75} />
      )}
    </span>
  );
}

export function ClientDocuments({
  clientId,
  documents: initialDocuments,
  canEdit,
  storageFull,
}: {
  clientId: string;
  documents: BrokerDocumentRow[];
  canEdit: boolean;
  storageFull: boolean;
}) {
  const router = useRouter();
  const sectionRef = React.useRef<HTMLDivElement>(null);
  const filesInputRef = React.useRef<HTMLInputElement>(null);
  const folderInputRef = React.useRef<HTMLInputElement>(null);
  const [documents, setDocuments] = React.useState(initialDocuments);
  const [batch, setBatch] = React.useState<Batch | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [progress, setProgress] = React.useState({ done: 0, total: 0 });
  const [reading, setReading] = React.useState(false);
  /** Des fichiers survolent la fiche : la zone de dépôt se signale. */
  const [dragActive, setDragActive] = React.useState(false);
  const [pendingDeleteId, setPendingDeleteId] = React.useState<string | null>(
    null,
  );
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = React.useState<{
    id: string;
    title: string;
  } | null>(null);

  React.useEffect(() => {
    setDocuments(initialDocuments);
  }, [initialDocuments]);

  function stage(picked: PickedFile[], truncated: boolean) {
    if (picked.length === 0) return;
    setBatch((previous) =>
      mergeIntoBatch(previous, picked, documents, truncated),
    );
    // La fiche est longue : le lot s'affiche là où il se vérifie.
    requestAnimationFrame(() =>
      sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  /**
   * Un dépôt, sur la zone ou n'importe où sur la fiche. Synchrone jusqu'à
   * readDroppedFiles : la liste glissée n'existe que pendant l'événement.
   */
  function handleDrop(dataTransfer: DataTransfer) {
    if (storageFull) {
      toast.error("Quota de stockage atteint", {
        description: "Libérez de l’espace avant d’importer de nouveaux fichiers.",
      });
      return;
    }
    if (importing) {
      toast.info("Un import est en cours.", {
        description: "Déposez la suite une fois celui-ci terminé.",
      });
      return;
    }
    const scan = readDroppedFiles(dataTransfer);
    const batchOpen = batch !== null;
    setReading(true);
    void scan
      .then(({ files, truncated }) => {
        // Le geste le plus courant : un ou quelques emails glissés depuis
        // Outlook. Rien à classer — ils sont rangés aussitôt.
        const meaningful = files.filter((f) => !isSystemFile(f.file.name));
        if (
          !batchOpen &&
          meaningful.length > 0 &&
          meaningful.length <= MAX_DIRECT_EMAILS &&
          meaningful.every((f) => isEmailFileName(f.file.name))
        ) {
          void importEmailsDirectly(meaningful.map((f) => f.file));
          return;
        }
        stage(files, truncated);
      })
      .catch(() => toast.error("Lecture des fichiers impossible."))
      .finally(() => setReading(false));
  }

  async function importEmailsDirectly(files: File[]) {
    setImporting(true);
    let imported = 0;
    try {
      for (const file of files) {
        const result = await importEmailFile(clientId, file);
        if (result.ok) imported += 1;
        else toast.error(file.name, { description: result.message });
      }
    } finally {
      setImporting(false);
    }
    if (imported > 0) {
      window.dispatchEvent(new Event(DOSSIER_EMAILS_CHANGED_EVENT));
      router.refresh();
      toast.success(
        imported === 1
          ? "Email rangé dans le dossier."
          : `${imported} emails rangés dans le dossier.`,
        { description: "Retrouvez-les dans « Emails du dossier »." },
      );
    }
  }

  // Les gestionnaires fenêtre lisent l'état du moment, pas celui du montage.
  const dropRef = React.useRef(handleDrop);
  React.useEffect(() => {
    dropRef.current = handleDrop;
  });

  /**
   * Toute la fiche accepte les fichiers : on glisse un dossier « sur la fiche
   * client », pas sur une zone qu'il faudrait d'abord trouver en défilant. Sans
   * cela, un fichier lâché à côté s'ouvrirait dans l'onglet, hors de l'outil.
   */
  React.useEffect(() => {
    if (!canEdit) return;
    let depth = 0;
    const onDragEnter = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      depth += 1;
      setDragActive(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragActive(false);
    };
    const onDragOver = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onDrop = (e: DragEvent) => {
      depth = 0;
      setDragActive(false);
      if (!dragHasFiles(e.dataTransfer) || e.defaultPrevented) return;
      e.preventDefault();
      if (e.dataTransfer) dropRef.current(e.dataTransfer);
    };
    const onDragEnd = () => {
      depth = 0;
      setDragActive(false);
    };
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragend", onDragEnd);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragend", onDragEnd);
    };
  }, [canEdit]);

  function handleInput(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = filesFromInput(event.target.files);
    event.target.value = "";
    stage(picked, false);
  }

  function updateItem(key: string, patch: Partial<StagedItem>) {
    setBatch((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item) =>
              item.key === key ? { ...item, ...patch } : item,
            ),
          }
        : current,
    );
  }

  function removeItem(key: string) {
    setBatch((current) => {
      if (!current) return current;
      const items = current.items.filter((item) => item.key !== key);
      return items.length === 0 && current.skipped.length === 0
        ? null
        : { ...current, items };
    });
  }

  /**
   * Un fichier après l'autre : le compteur de stockage du cabinet se met à jour
   * à chaque pièce, et un quota atteint arrête le lot au lieu de le laisser
   * échouer fichier par fichier.
   */
  async function runImport() {
    if (!batch || importing) return;
    const queue = batch.items.filter((item) => item.status !== "done");
    if (queue.length === 0) return;

    setImporting(true);
    setProgress({ done: 0, total: queue.length });
    let imported = 0;
    let importedEmails = 0;
    let failed = 0;
    let quotaReached = false;

    for (const item of queue) {
      if (quotaReached) {
        failed += 1;
        updateItem(item.key, {
          status: "error",
          error: "Quota de stockage atteint.",
        });
        continue;
      }
      updateItem(item.key, { status: "uploading", error: undefined });
      if (item.kind === "email") {
        const result = await importEmailFile(clientId, item.file);
        if (result.ok) {
          imported += 1;
          importedEmails += 1;
          updateItem(item.key, { status: "done" });
        } else {
          failed += 1;
          if (result.reason === "storage_quota_exceeded") quotaReached = true;
          updateItem(item.key, { status: "error", error: result.message });
        }
        setProgress((p) => ({ ...p, done: p.done + 1 }));
        continue;
      }
      const result = await uploadBrokerDocument(
        clientId,
        item.file,
        item.category,
        item.title,
      );
      if (result.ok) {
        imported += 1;
        updateItem(item.key, { status: "done" });
        setDocuments((current) => [result.document, ...current]);
      } else {
        failed += 1;
        if (result.reason === "storage_quota_exceeded") quotaReached = true;
        updateItem(item.key, { status: "error", error: result.message });
      }
      setProgress((p) => ({ ...p, done: p.done + 1 }));
    }

    setImporting(false);
    if (imported > 0) router.refresh();
    if (importedEmails > 0) {
      window.dispatchEvent(new Event(DOSSIER_EMAILS_CHANGED_EVENT));
    }

    if (failed === 0) {
      setBatch(null);
      toast.success(
        imported === 1
          ? "Document ajouté au dossier."
          : `${imported} documents ajoutés au dossier.`,
        importedEmails > 0
          ? {
              description:
                importedEmails === 1
                  ? "L’email est rangé dans « Emails du dossier »."
                  : `Les ${importedEmails} emails sont rangés dans « Emails du dossier ».`,
            }
          : undefined,
      );
      return;
    }
    // Ce qui est importé est déjà dans la liste : le lot ne garde que les échecs.
    setBatch((current) =>
      current
        ? {
            ...current,
            items: current.items.filter((item) => item.status !== "done"),
          }
        : current,
    );
    toast.error(
      failed === 1
        ? "Un fichier n’a pas pu être importé."
        : `${failed} fichiers n’ont pas pu être importés.`,
      imported > 0
        ? {
            description:
              imported === 1
                ? "Le reste du lot a bien été ajouté."
                : `${imported} documents ont bien été ajoutés.`,
          }
        : undefined,
    );
  }

  async function download(doc: BrokerDocumentRow) {
    setBusyId(doc.id);
    try {
      const res = await fetch(
        `/api/broker/clients/${clientId}/documents/${doc.id}/download`,
      );
      const data = (await res.json().catch(() => null)) as
        | { success: true; url: string }
        | { success: false }
        | null;
      if (!res.ok || !data || !("url" in data)) {
        toast.error("Téléchargement indisponible.");
        return;
      }
      window.open(data.url, "_blank", "noopener,noreferrer");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete(doc: BrokerDocumentRow) {
    setBusyId(doc.id);
    try {
      const res = await fetch(
        `/api/broker/clients/${clientId}/documents/${doc.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          message?: string;
        } | null;
        toast.error("Suppression impossible", {
          description: data?.message,
        });
        return;
      }
      setDocuments((current) => current.filter((d) => d.id !== doc.id));
      setPendingDeleteId(null);
      toast.success("Document supprimé.");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount =
    batch?.items.filter((item) => item.status !== "done").length ?? 0;
  const zoneHighlighted = dragActive && !storageFull;

  return (
    <div ref={sectionRef} className="scroll-mt-6 space-y-4">
      {canEdit ? (
        <div
          data-tour="client-documents"
          className="flex flex-col gap-3 rounded-lg border border-dashed px-4 py-3.5 transition-colors duration-150 sm:flex-row sm:items-center"
          style={{
            borderColor: zoneHighlighted
              ? "var(--accent)"
              : "var(--border-strong)",
            background: zoneHighlighted
              ? "var(--accent-soft)"
              : "var(--bg-surface)",
          }}
        >
          <span
            className="hidden size-9 shrink-0 items-center justify-center rounded-lg sm:flex"
            style={{
              background: zoneHighlighted
                ? "var(--bg-surface)"
                : "var(--brand-navy-50)",
              border: "1px solid var(--border-1)",
              color: zoneHighlighted
                ? "var(--accent-foreground)"
                : "var(--brand-navy-700)",
            }}
          >
            {reading || (importing && !batch) ? (
              <Loader2 className="size-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Upload className="size-4" strokeWidth={1.75} />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p
              className="text-[13px] font-semibold"
              style={{
                color: zoneHighlighted
                  ? "var(--accent-foreground)"
                  : "var(--fg-1)",
              }}
            >
              {reading
                ? "Lecture des fichiers…"
                : importing && !batch
                  ? "Rangement de l’email…"
                  : zoneHighlighted
                  ? "Déposez pour préparer l’import"
                  : "Glissez vos fichiers ou un dossier entier"}
            </p>
            <p className="text-[12px] leading-5 text-[var(--fg-3)]">
              {/* Constant pendant le glisser : la zone ne change pas de
                  hauteur, la fiche ne saute pas sous le pointeur. */}
              N’importe où sur la fiche · PDF, images, Word, Excel ·{" "}
              {Math.round(MAX_DOCUMENT_SIZE_BYTES / 1024 / 1024)} Mo max par
              fichier
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => filesInputRef.current?.click()}
              disabled={importing || storageFull}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-md px-3.5 text-[13px] font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                background: "var(--primary)",
                color: "var(--primary-foreground)",
                border: "1px solid var(--primary)",
              }}
            >
              <Upload className="size-3.5" strokeWidth={2} />
              Choisir des fichiers
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              disabled={importing || storageFull}
              title="Importer tout un dossier de votre ordinateur"
              className="inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-[13px] font-medium text-[var(--fg-2)] transition-colors duration-150 hover:bg-[var(--bg-sunken)] disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                borderColor: "var(--border-1)",
                background: "var(--bg-surface)",
              }}
            >
              <FolderUp className="size-3.5" strokeWidth={1.75} />
              Un dossier
            </button>
          </div>

          <input
            ref={filesInputRef}
            type="file"
            multiple
            accept={documentUploadAccept}
            onChange={handleInput}
            className="hidden"
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            {...directoryInputProps}
            onChange={handleInput}
            className="hidden"
          />
        </div>
      ) : null}

      <AnimatePresence initial={false}>
        {batch ? (
          <motion.div
            key="batch"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden rounded-lg border bg-[var(--bg-surface)]"
            style={{
              borderColor: "var(--border-1)",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div
              className="border-b px-4 py-3"
              style={{ borderColor: "var(--border-1)" }}
            >
              <p className="text-[13px] font-semibold text-[var(--fg-1)]">
                {importing
                  ? `Import en cours — ${progress.done} / ${progress.total}`
                  : pendingCount === 0
                    ? "Aucun fichier à importer"
                    : batch.items.some((item) => item.status === "error")
                      ? pendingCount === 1
                        ? "1 fichier n’a pas été importé"
                        : `${pendingCount} fichiers n’ont pas été importés`
                      : pendingCount === 1
                        ? "1 fichier prêt à importer"
                        : `${pendingCount} fichiers prêts à importer`}
              </p>
              <p className="mt-0.5 text-[12px] leading-5 text-[var(--fg-3)]">
                {importing
                  ? "Vous pouvez continuer à consulter la fiche."
                  : pendingCount > 0
                    ? "Vérifiez la catégorie de chaque pièce, puis importez."
                    : "Rien dans ce dépôt ne peut entrer dans le dossier."}
              </p>
              {importing && progress.total > 0 ? (
                <div
                  className="mt-2.5 h-1 overflow-hidden rounded-full"
                  style={{ background: "var(--bg-sunken)" }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-200 ease-out"
                    style={{
                      width: `${Math.round((progress.done / progress.total) * 100)}%`,
                      background: "var(--primary)",
                    }}
                  />
                </div>
              ) : null}
            </div>

            {batch.items.length > 0 ? (
              <ul
                className="max-h-[360px] divide-y overflow-y-auto"
                style={{ borderColor: "var(--border-1)" }}
              >
                {batch.items.map((item) => (
                  <li key={item.key} className="flex items-center gap-3 px-4 py-2.5">
                    <StagedStatusIcon status={item.status} />
                    <div className="min-w-0 flex-1">
                      <p
                        className="truncate text-[13px] font-medium text-[var(--fg-1)]"
                        title={item.title}
                      >
                        {item.title}
                      </p>
                      <p
                        className="truncate text-[11.5px]"
                        style={{
                          color:
                            item.status === "error"
                              ? "var(--status-error-fg)"
                              : "var(--fg-3)",
                        }}
                      >
                        {item.status === "error" && item.error
                          ? item.error
                          : formatBytes(item.file.size)}
                      </p>
                    </div>
                    {item.kind === "email" ? (
                      <span
                        className="inline-flex h-8 w-[136px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[12.5px] text-[var(--fg-2)] sm:w-[168px]"
                        style={{
                          borderColor: "var(--border-1)",
                          background: "var(--background-subtle)",
                        }}
                        title="Rangé dans les emails du dossier"
                      >
                        <Mail className="size-3.5 shrink-0" strokeWidth={1.75} />
                        Email
                      </span>
                    ) : (
                      <Select
                        value={item.category}
                        onValueChange={(value) =>
                          updateItem(item.key, {
                            category: value as BrokerDocumentCategory,
                          })
                        }
                        disabled={importing || item.status === "done"}
                      >
                        <SelectTrigger
                          size="sm"
                          aria-label={`Catégorie de ${item.title}`}
                          className="w-[136px] shrink-0 text-[12.5px] sm:w-[168px]"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {uploadableCategories.map((cat) => (
                            <SelectItem key={cat} value={cat}>
                              {brokerDocumentCategoryLabels[cat]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    {importing || item.status === "done" ? (
                      <span className="size-8 shrink-0" aria-hidden />
                    ) : (
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        aria-label={`Retirer ${item.title} de l’import`}
                        title="Retirer de l’import"
                        className="flex size-8 shrink-0 items-center justify-center rounded-md text-[var(--fg-3)] transition-colors duration-150 hover:bg-[var(--bg-sunken)] hover:text-[var(--fg-1)]"
                      >
                        <X className="size-3.5" strokeWidth={2} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}

            {batch.skipped.length > 0 || batch.overflow > 0 || batch.truncated ? (
              <div
                className="space-y-1.5 border-t px-4 py-3"
                style={{
                  borderColor: "var(--border-1)",
                  background: "var(--background-subtle)",
                }}
              >
                {batch.skipped.length > 0 ? (
                  <>
                    <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--fg-4)]">
                      Non importés · {batch.skipped.length}
                    </p>
                    <ul className="max-h-[140px] space-y-1 overflow-y-auto">
                      {batch.skipped.map((item) => (
                        <li
                          key={item.key}
                          className="flex items-baseline gap-2 text-[12px] leading-5"
                        >
                          <span
                            className="min-w-0 truncate text-[var(--fg-2)]"
                            title={item.name}
                          >
                            {item.name}
                          </span>
                          <span className="shrink-0 text-[var(--fg-4)]">
                            {item.reason}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {batch.overflow > 0 || batch.truncated ? (
                  <p className="text-[12px] leading-5 text-[var(--fg-3)]">
                    {batch.overflow > 0
                      ? `${batch.overflow} autre${batch.overflow > 1 ? "s" : ""} fichier${batch.overflow > 1 ? "s" : ""} au-delà de ${MAX_FILES_PER_IMPORT} par import.`
                      : "Ce dossier est très volumineux : seule une partie a été lue."}{" "}
                    Redéposez le dossier une fois cet import terminé : ce qui
                    est déjà dans le dossier client sera reconnu et ignoré.
                  </p>
                ) : null}
              </div>
            ) : null}

            <div
              className="flex items-center justify-end gap-2 border-t px-4 py-3"
              style={{ borderColor: "var(--border-1)" }}
            >
              <button
                type="button"
                onClick={() => setBatch(null)}
                disabled={importing}
                className="inline-flex h-9 items-center rounded-md border px-3 text-[13px] font-medium text-[var(--fg-2)] transition-colors duration-150 hover:bg-[var(--bg-sunken)] disabled:cursor-not-allowed disabled:opacity-60"
                style={{ borderColor: "var(--border-1)" }}
              >
                {pendingCount === 0 ||
                batch.items.some((item) => item.status === "error")
                  ? "Fermer"
                  : "Annuler"}
              </button>
              {pendingCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void runImport()}
                  disabled={importing || storageFull}
                  className="inline-flex h-9 items-center gap-2 rounded-md px-3.5 text-[13px] font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60"
                  style={{
                    background: "var(--primary)",
                    color: "var(--primary-foreground)",
                    border: "1px solid var(--primary)",
                  }}
                >
                  {importing ? (
                    <Loader2 className="size-3.5 animate-spin" strokeWidth={2} />
                  ) : (
                    <Upload className="size-3.5" strokeWidth={2} />
                  )}
                  {importing
                    ? "Import en cours…"
                    : batch.items.some((item) => item.status === "error")
                      ? "Réessayer"
                      : pendingCount === 1
                        ? "Importer le fichier"
                        : `Importer ${pendingCount} fichiers`}
                </button>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {storageFull && canEdit ? (
        <p
          className="rounded-md border px-3 py-2 text-[12.5px]"
          style={{
            borderColor: "var(--status-error-bd)",
            background: "var(--status-error-bg)",
            color: "var(--status-error-fg)",
          }}
        >
          Quota de stockage atteint — libérez de l’espace avant d’importer de
          nouveaux fichiers.
        </p>
      ) : null}

      {documents.length > 0 ? (
        <ul
          className="divide-y overflow-hidden rounded-md border"
          style={{ borderColor: "var(--border-1)" }}
        >
          {documents.map((doc) => (
            <li
              key={doc.id}
              className="flex items-center gap-3 px-3.5 py-3"
              style={{ background: "var(--bg-surface)" }}
            >
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-lg"
                style={{
                  background: "var(--brand-navy-50)",
                  border: "1px solid var(--border-1)",
                  color: "var(--brand-navy-700)",
                }}
              >
                <FileText className="size-4" strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-[var(--fg-1)]">
                  {doc.title}
                </p>
                <p className="truncate text-[11.5px] text-[var(--fg-3)]">
                  {documentCategoryLabel(doc.category)} ·{" "}
                  {formatBytes(doc.size_bytes)} · {formatDate(doc.created_at)}
                </p>
              </div>

              {pendingDeleteId === doc.id ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => confirmDelete(doc)}
                    disabled={busyId === doc.id}
                    className="rounded-md px-2 py-1 text-[12px] font-semibold"
                    style={{
                      background: "var(--status-error-bg)",
                      color: "var(--status-error-fg)",
                      border: "1px solid var(--status-error-bd)",
                    }}
                  >
                    {busyId === doc.id ? "…" : "Supprimer"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteId(null)}
                    className="rounded-md px-2 py-1 text-[12px] text-[var(--fg-3)]"
                  >
                    Annuler
                  </button>
                </div>
              ) : (
                <div className="flex shrink-0 items-center gap-1">
                  {/* Voir avant de télécharger : vérifier une date sur une CNI
                      ne devrait pas obliger à sortir de l'outil. */}
                  <button
                    type="button"
                    onClick={() => setPreviewDoc({ id: doc.id, title: doc.title })}
                    aria-label="Ouvrir le document"
                    title="Ouvrir le document"
                    className="flex size-8 items-center justify-center rounded-md text-[var(--fg-3)] transition-colors hover:bg-[var(--brand-navy-50)] hover:text-[var(--fg-1)]"
                  >
                    <Eye className="size-4" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    onClick={() => download(doc)}
                    disabled={busyId === doc.id}
                    aria-label="Télécharger"
                    className="flex size-8 items-center justify-center rounded-md text-[var(--fg-3)] transition-colors hover:bg-[var(--brand-navy-50)] hover:text-[var(--fg-1)]"
                  >
                    {busyId === doc.id ? (
                      <Loader2 className="size-4 animate-spin" strokeWidth={1.75} />
                    ) : (
                      <Download className="size-4" strokeWidth={1.75} />
                    )}
                  </button>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => setPendingDeleteId(doc.id)}
                      aria-label="Supprimer"
                      className="flex size-8 items-center justify-center rounded-md text-[var(--fg-3)] transition-colors hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error-fg)]"
                    >
                      <Trash2 className="size-4" strokeWidth={1.75} />
                    </button>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div
          className="flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-8 text-center"
          style={{ borderColor: "var(--border-strong)" }}
        >
          <Paperclip className="size-5 text-[var(--fg-4)]" strokeWidth={1.5} />
          <p className="text-[13px] font-medium text-[var(--fg-1)]">
            Aucun document
          </p>
          <p className="max-w-sm text-[12px] leading-5 text-[var(--fg-3)]">
            Importez contrats, pièces d’identité, RIB et devis compagnies. Tout
            reste rattaché à ce dossier et sécurisé.
          </p>
        </div>
      )}

      {previewDoc ? (
        <DocumentPreviewDialog
          open
          onOpenChange={(next) => {
            if (!next) setPreviewDoc(null);
          }}
          clientId={clientId}
          documentId={previewDoc.id}
          title={previewDoc.title}
        />
      ) : null}
    </div>
  );
}
