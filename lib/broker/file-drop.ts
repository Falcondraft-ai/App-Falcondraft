/**
 * Fichiers glissés ou choisis, dossiers compris, mis à plat avec leur chemin.
 *
 * Un dossier glissé depuis l'Explorateur ou le Finder n'arrive PAS dans
 * `dataTransfer.files` : le navigateur n'y met que le dossier lui-même,
 * illisible. Il faut passer par les entrées (`webkitGetAsEntry`) et descendre
 * l'arborescence. Côté sélecteur, `<input webkitdirectory>` donne directement
 * les fichiers, avec leur `webkitRelativePath`.
 *
 * Navigateur seulement.
 */

export type PickedFile = {
  file: File;
  /** « Dupont/Auto/carte grise.pdf » pour un dossier, le nom seul sinon. */
  path: string;
};

/**
 * Au-delà, on cesse de parcourir : quelqu'un a glissé « Documents » entier par
 * mégarde, et lire cinquante mille entrées figerait l'onglet.
 */
export const MAX_SCANNED_FILES = 2000;

export type DropScan = { files: PickedFile[]; truncated: boolean };

/** Ce qu'on glisse contient-il des fichiers (et pas un email de « Vos emails ») ? */
export function dragHasFiles(dataTransfer: DataTransfer | null): boolean {
  return Boolean(dataTransfer && Array.from(dataTransfer.types).includes("Files"));
}

function readFile(entry: FileSystemFileEntry): Promise<File | null> {
  return new Promise((resolve) => entry.file(resolve, () => resolve(null)));
}

/** `readEntries` rend les enfants par paquets (100 sous Chrome) : on boucle. */
async function readChildren(dir: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = dir.createReader();
  const children: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve) =>
      reader.readEntries(resolve, () => resolve([])),
    );
    if (batch.length === 0) return children;
    children.push(...batch);
  }
}

async function walk(
  entry: FileSystemEntry,
  prefix: string,
  scan: DropScan,
): Promise<void> {
  if (scan.files.length >= MAX_SCANNED_FILES) {
    scan.truncated = true;
    return;
  }
  if (entry.isFile) {
    const file = await readFile(entry as FileSystemFileEntry);
    if (file) scan.files.push({ file, path: `${prefix}${file.name}` });
    return;
  }
  if (entry.isDirectory) {
    const children = await readChildren(entry as FileSystemDirectoryEntry);
    for (const child of children) {
      await walk(child, `${prefix}${entry.name}/`, scan);
    }
  }
}

/**
 * À appeler DANS le gestionnaire `drop`, sans `await` avant : la liste des
 * éléments est vidée dès la fin de l'événement. Les entrées sont saisies tout
 * de suite, l'arborescence lue ensuite.
 */
export function readDroppedFiles(dataTransfer: DataTransfer): Promise<DropScan> {
  const entries: FileSystemEntry[] = [];
  const loose: File[] = [];
  for (const item of Array.from(dataTransfer.items ?? [])) {
    if (item.kind !== "file") continue;
    const entry = item.webkitGetAsEntry?.() ?? null;
    if (entry) {
      entries.push(entry);
    } else {
      const file = item.getAsFile();
      if (file) loose.push(file);
    }
  }
  // Navigateur sans `items` : les fichiers simples restent lisibles.
  if (entries.length === 0 && loose.length === 0) {
    loose.push(...Array.from(dataTransfer.files ?? []));
  }

  return (async () => {
    const scan: DropScan = {
      files: loose.map((file) => ({ file, path: file.name })),
      truncated: false,
    };
    for (const entry of entries) await walk(entry, "", scan);
    return scan;
  })();
}

/** Fichiers d'un `<input type="file">`, dossier choisi compris. */
export function filesFromInput(list: FileList | null): PickedFile[] {
  return Array.from(list ?? []).map((file) => ({
    file,
    path: file.webkitRelativePath || file.name,
  }));
}

/**
 * Le libellé d'un fichier dans le dossier client. Le dossier glissé lui-même
 * porte en général le nom du client — le répéter n'apprend rien. Ses
 * sous-dossiers, eux, disent ce qu'est la pièce : « Auto / carte grise.pdf ».
 */
export function titleFromPath(path: string): string {
  const parts = path.split("/").filter(Boolean);
  if (parts.length <= 2) return parts.at(-1) ?? path;
  return parts.slice(1).join(" / ");
}
