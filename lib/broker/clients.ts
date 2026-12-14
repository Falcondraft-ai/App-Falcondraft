import type { BrokerClientRow } from "@/types/database";

// ---------------------------------------------------------------------------
// Pipeline statuses
// ---------------------------------------------------------------------------
export const brokerClientStatuses = [
  "new",
  "in_progress",
  "advice_ready",
  "awaiting_signature",
  "signed",
  "closed",
  "lost",
] as const;

export type BrokerClientStatus = (typeof brokerClientStatuses)[number];

export const brokerClientStatusLabels: Record<BrokerClientStatus, string> = {
  new: "Nouveau",
  in_progress: "En cours",
  advice_ready: "Devoir de conseil prêt",
  awaiting_signature: "Signature en attente",
  signed: "Signé",
  closed: "Clôturé",
  lost: "Perdu",
};

/** Maps a status to a design-token tone used by the status badge. */
export const brokerClientStatusTone: Record<
  BrokerClientStatus,
  "neutral" | "info" | "accent" | "warning" | "success" | "muted"
> = {
  new: "info",
  in_progress: "accent",
  advice_ready: "accent",
  awaiting_signature: "warning",
  signed: "success",
  closed: "muted",
  lost: "muted",
};

export function isBrokerClientStatus(
  value: string,
): value is BrokerClientStatus {
  return (brokerClientStatuses as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Types de dossier
// ---------------------------------------------------------------------------
/**
 * Un dossier décrit soit un ASSURÉ (particulier, entreprise), soit un
 * CORRESPONDANT (compagnie, plateforme, fournisseur).
 *
 * La distinction n'est pas cosmétique : un correspondant n'a ni devoir de
 * conseil, ni conformité LCB-FT, ni place dans le portefeuille. Il sert à
 * ranger des échanges et des documents, rien de plus.
 */
export const brokerClientTypes = ["individual", "company", "carrier"] as const;

export type BrokerClientType = (typeof brokerClientTypes)[number];

export const brokerClientTypeLabels: Record<BrokerClientType, string> = {
  individual: "Particulier",
  company: "Entreprise",
  carrier: "Compagnie",
};

export const brokerClientTypeHints: Record<BrokerClientType, string> = {
  individual: "Un assuré, personne physique",
  company: "Un assuré, personne morale",
  carrier: "Compagnie, plateforme ou fournisseur — pas un assuré",
};

export function isBrokerClientType(value: string): value is BrokerClientType {
  return (brokerClientTypes as readonly string[]).includes(value);
}

export function brokerClientTypeLabel(value: string | null | undefined): string {
  if (value && isBrokerClientType(value)) return brokerClientTypeLabels[value];
  return brokerClientTypeLabels.individual;
}

/** Le dossier porte un nom de structure, pas un état civil. */
export function isNamedByCompany(clientType: string | null | undefined): boolean {
  return clientType === "company" || clientType === "carrier";
}

/**
 * Ce dossier compte-t-il dans le portefeuille ?
 *
 * Seul garde-fou contre la dérive des chiffres : tout compteur, export ou
 * statistique passe par là plutôt que de tester `client_type` à la main.
 */
export function isPortfolioClient(clientType: string | null | undefined): boolean {
  return clientType !== "carrier";
}

// ---------------------------------------------------------------------------
// Insurance branches — fixed set for the bespoke broker (non éditable)
// ---------------------------------------------------------------------------
export const brokerInsuranceTypes = [
  "immobilier",
  "personnes",
  "auto",
  "pro",
  "autre",
] as const;

export type BrokerInsuranceType = (typeof brokerInsuranceTypes)[number];

export const brokerInsuranceTypeLabels: Record<BrokerInsuranceType, string> = {
  immobilier: "Immobilier",
  personnes: "Assurances de personnes",
  auto: "Auto",
  pro: "Professionnels",
  autre: "Autre",
};

/** Optional one-line hint shown under a branch to clarify what it covers. */
export const brokerInsuranceTypeHints: Record<BrokerInsuranceType, string> = {
  immobilier: "Habitation, immeubles, PNO, emprunteur…",
  personnes: "Santé, prévoyance, vie, retraite — tout ce qui touche la personne",
  auto: "Véhicules, flotte, moto…",
  pro: "Entreprises, RC pro, multirisque, décennale…",
  autre: "Tout dossier hors catégories ci-dessus",
};

/**
 * Legacy branch values (from earlier models) mapped to their closest current
 * branch so existing dossiers stay readable.
 */
const legacyBranchLabels: Record<string, string> = {
  vie: "Assurances de personnes",
  sante: "Assurances de personnes",
  prevoyance: "Assurances de personnes",
  epargne: "Assurances de personnes",
  habitation: "Immobilier",
  emprunteur: "Immobilier",
};

export function insuranceTypeLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return (
    brokerInsuranceTypeLabels[value as BrokerInsuranceType] ??
    legacyBranchLabels[value] ??
    value
  );
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------
export function brokerClientDisplayName(
  client: Pick<
    BrokerClientRow,
    "client_type" | "first_name" | "last_name" | "company_name"
  >,
): string {
  if (isNamedByCompany(client.client_type)) {
    return client.company_name?.trim() || "Dossier sans nom";
  }
  const full = [client.first_name, client.last_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  return full || client.company_name?.trim() || "Client sans nom";
}

export function brokerClientInitials(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.at(0)?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

// ---------------------------------------------------------------------------
// Coordonnées — une principale, des secondaires (migration 0064)
// ---------------------------------------------------------------------------

/** Au-delà, une liste de coordonnées n'est plus une fiche mais un annuaire. */
export const MAX_EXTRA_CONTACTS = 10;

/**
 * Toutes les adresses d'un dossier, la principale d'abord : minuscules, sans
 * doublon. C'est CETTE liste qui sert à reconnaître un client — un email reçu
 * depuis son adresse pro doit retrouver le même dossier que depuis la perso.
 *
 * `extra_emails` peut manquer (base pas encore migrée, select partiel) : la
 * principale suffit alors, rien ne casse.
 */
export function clientEmailAddresses(
  client: Pick<BrokerClientRow, "email"> & {
    extra_emails?: string[] | null;
  },
): string[] {
  const seen = new Set<string>();
  for (const raw of [client.email, ...(client.extra_emails ?? [])]) {
    const address = raw?.trim().toLowerCase();
    if (address) seen.add(address);
  }
  return [...seen];
}

/** Tous les numéros d'un dossier, le principal d'abord, tels que saisis. */
export function clientPhoneNumbers(
  client: Pick<BrokerClientRow, "phone"> & {
    extra_phones?: string[] | null;
  },
): string[] {
  const seen = new Map<string, string>();
  for (const raw of [client.phone, ...(client.extra_phones ?? [])]) {
    const value = raw?.trim();
    if (value && !seen.has(phoneDigits(value))) seen.set(phoneDigits(value), value);
  }
  return [...seen.values()];
}

/** « 06 12 34 56 78 » et « 06.12.34.56.78 » sont le même numéro. */
export function phoneDigits(value: string): string {
  return value.replace(/[^0-9+]/g, "");
}

/**
 * Nettoie les adresses secondaires avant écriture : minuscules, vides et
 * doublons écartés, la principale retirée (elle n'a pas à figurer deux fois).
 */
export function normalizeExtraEmails(
  values: readonly string[],
  primary: string | null | undefined,
): string[] {
  const skip = new Set<string>();
  const main = primary?.trim().toLowerCase();
  if (main) skip.add(main);
  const out: string[] = [];
  for (const raw of values) {
    const address = raw.trim().toLowerCase();
    if (!address || skip.has(address)) continue;
    skip.add(address);
    out.push(address);
  }
  return out.slice(0, MAX_EXTRA_CONTACTS);
}

/** Même chose pour les numéros, comparés sur leurs seuls chiffres. */
export function normalizeExtraPhones(
  values: readonly string[],
  primary: string | null | undefined,
): string[] {
  const skip = new Set<string>();
  const main = primary?.trim();
  if (main) skip.add(phoneDigits(main));
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    const key = phoneDigits(value);
    if (!value || !key || skip.has(key)) continue;
    skip.add(key);
    out.push(value);
  }
  return out.slice(0, MAX_EXTRA_CONTACTS);
}

/**
 * Filtre PostgREST de recherche d'un dossier : nom, coordonnées principales,
 * et coordonnées secondaires via la colonne générée `contacts_search`. Une
 * saisie qui ressemble à un numéro est aussi cherchée sur ses seuls chiffres :
 * « 06 12 34 56 78 » retrouve « 0612345678 », et l'inverse.
 */
export function brokerClientSearchFilter(search: string): string {
  const term = `%${search}%`;
  const filters = [
    `first_name.ilike.${term}`,
    `last_name.ilike.${term}`,
    `company_name.ilike.${term}`,
    `email.ilike.${term}`,
    `phone.ilike.${term}`,
    `contacts_search.ilike.${term}`,
  ];
  const digits = search.replace(/\D/g, "");
  if (/^[\d\s.+()-]+$/.test(search) && digits.length >= 4 && digits !== search) {
    filters.push(`contacts_search.ilike.%${digits}%`);
  }
  return filters.join(",");
}

/**
 * Les coordonnées secondaires d'un dossier, en clés absentes quand il n'en a
 * pas : pour le copilote et le briefing, une liste vide est du bruit payé en
 * jetons.
 */
export function secondaryContacts(
  client: Pick<BrokerClientRow, "email" | "phone"> & {
    extra_emails?: string[] | null;
    extra_phones?: string[] | null;
  },
): { other_emails?: string[]; other_phones?: string[] } {
  const emails = normalizeExtraEmails(client.extra_emails ?? [], client.email);
  const phones = normalizeExtraPhones(client.extra_phones ?? [], client.phone);
  return {
    ...(emails.length > 0 ? { other_emails: emails } : {}),
    ...(phones.length > 0 ? { other_phones: phones } : {}),
  };
}
