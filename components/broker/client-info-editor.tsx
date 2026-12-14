"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import {
  Cake,
  Globe,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Tag,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DateField } from "@/components/broker/date-field";
import {
  brokerInsuranceTypeLabels,
  brokerInsuranceTypes,
  insuranceTypeLabel,
  isNamedByCompany,
  MAX_EXTRA_CONTACTS,
  normalizeExtraEmails,
  normalizeExtraPhones,
  type BrokerClientType,
} from "@/lib/broker/clients";
import type { BrokerClientRow } from "@/types/database";

/** "1985-04-12" → "12/04/1985 · 40 ans". */
function formatBirthDate(value: string | null): string {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const [, y, m, d] = match;
  const birth = new Date(Number(y), Number(m) - 1, Number(d));
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const monthDiff = now.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birth.getDate())) {
    age -= 1;
  }
  return `${d}/${m}/${y} · ${age} ans`;
}

function Row({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span
        className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md"
        style={{
          background: "var(--brand-navy-50)",
          color: "var(--brand-navy-700)",
          border: "1px solid var(--border-1)",
        }}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--fg-4)]">
          {label}
        </p>
        <p className="mt-0.5 break-words text-[13.5px] font-medium text-[var(--fg-1)]">
          {value || <span className="text-[var(--fg-4)]">—</span>}
        </p>
      </div>
    </div>
  );
}

/** Le principal d'abord, puis les secondaires — tels que le dossier les porte. */
function displayedEmails(client: BrokerClientRow): string[] {
  const primary = client.email?.trim() || null;
  return [
    ...(primary ? [primary] : []),
    ...normalizeExtraEmails(client.extra_emails ?? [], primary),
  ];
}

function displayedPhones(client: BrokerClientRow): string[] {
  const primary = client.phone?.trim() || null;
  return [
    ...(primary ? [primary] : []),
    ...normalizeExtraPhones(client.extra_phones ?? [], primary),
  ];
}

/** Volontairement large : le serveur tranche, ceci évite juste l'aller-retour. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Une coordonnée par ligne. Dès qu'il y en a plusieurs, la première porte la
 * mention « principal » : c'est elle qui part sur le devoir de conseil.
 */
function ContactValues({ values }: { values: string[] }) {
  if (values.length === 0) return null;
  if (values.length === 1) return <>{values[0]}</>;
  return (
    <span className="flex flex-col gap-1">
      {values.map((value, index) => (
        <span key={value} className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 break-words">{value}</span>
          {index === 0 ? (
            <span className="shrink-0 text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--fg-4)]">
              Principal
            </span>
          ) : null}
        </span>
      ))}
    </span>
  );
}

/**
 * Champ principal + coordonnées secondaires, ajoutées et retirées sur place.
 * Une ligne ajoutée reçoit le focus : on vient de cliquer pour la remplir.
 */
function ContactListField({
  id,
  label,
  type,
  primary,
  onPrimaryChange,
  extras,
  onExtrasChange,
  addLabel,
  removeLabel,
  placeholder,
}: {
  id: string;
  label: string;
  type: "email" | "tel";
  primary: string;
  onPrimaryChange: (value: string) => void;
  extras: string[];
  onExtrasChange: (values: string[]) => void;
  addLabel: string;
  removeLabel: string;
  placeholder: string;
}) {
  const [focusIndex, setFocusIndex] = React.useState<number | null>(null);
  const inputRefs = React.useRef<(HTMLInputElement | null)[]>([]);

  React.useEffect(() => {
    if (focusIndex === null) return;
    inputRefs.current[focusIndex]?.focus();
    setFocusIndex(null);
  }, [focusIndex]);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-1.5">
        <Input
          id={id}
          type={type}
          value={primary}
          onChange={(e) => onPrimaryChange(e.target.value)}
        />
        {/* Même largeur que les lignes secondaires, qui portent une croix. */}
        {extras.length > 0 ? (
          <span className="size-9 shrink-0" aria-hidden />
        ) : null}
      </div>
      {extras.map((value, index) => (
        <div key={index} className="flex items-center gap-1.5 pt-1">
          <Input
            ref={(node) => {
              inputRefs.current[index] = node;
            }}
            type={type}
            value={value}
            placeholder={placeholder}
            aria-label={`${label} ${index + 2}`}
            onChange={(e) =>
              onExtrasChange(
                extras.map((v, i) => (i === index ? e.target.value : v)),
              )
            }
          />
          <button
            type="button"
            onClick={() => onExtrasChange(extras.filter((_, i) => i !== index))}
            aria-label={removeLabel}
            title={removeLabel}
            className="flex size-9 shrink-0 items-center justify-center rounded-md text-[var(--fg-3)] transition-colors duration-150 hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error-fg)]"
          >
            <X className="size-3.5" strokeWidth={2} />
          </button>
        </div>
      ))}
      {extras.length < MAX_EXTRA_CONTACTS ? (
        <button
          type="button"
          onClick={() => {
            onExtrasChange([...extras, ""]);
            setFocusIndex(extras.length);
          }}
          className="inline-flex items-center gap-1 rounded-md py-1 text-[12.5px] font-medium text-[var(--fg-3)] transition-colors duration-150 hover:text-[var(--fg-1)]"
        >
          <Plus className="size-3.5" strokeWidth={2} />
          {addLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ClientInfoEditor({
  client,
  canEdit,
}: {
  client: BrokerClientRow;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const clientType = (client.client_type as BrokerClientType) ?? "individual";
  const isCarrier = clientType === "carrier";

  const [form, setForm] = React.useState({
    firstName: client.first_name ?? "",
    lastName: client.last_name ?? "",
    companyName: client.company_name ?? "",
    email: client.email ?? "",
    phone: client.phone ?? "",
    address: client.address ?? "",
    postalCode: client.postal_code ?? "",
    city: client.city ?? "",
    dateOfBirth: client.date_of_birth ?? "",
    birthCountry: client.birth_country ?? "",
    insuranceType: client.insurance_type ?? "",
    notes: client.notes ?? "",
  });

  const [extraEmails, setExtraEmails] = React.useState<string[]>(() =>
    normalizeExtraEmails(client.extra_emails ?? [], client.email),
  );
  const [extraPhones, setExtraPhones] = React.useState<string[]>(() =>
    normalizeExtraPhones(client.extra_phones ?? [], client.phone),
  );

  function update<K extends keyof typeof form>(key: K, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function reset() {
    setForm({
      firstName: client.first_name ?? "",
      lastName: client.last_name ?? "",
      companyName: client.company_name ?? "",
      email: client.email ?? "",
      phone: client.phone ?? "",
      address: client.address ?? "",
      postalCode: client.postal_code ?? "",
      city: client.city ?? "",
      dateOfBirth: client.date_of_birth ?? "",
      birthCountry: client.birth_country ?? "",
      insuranceType: client.insurance_type ?? "",
      notes: client.notes ?? "",
    });
    setExtraEmails(normalizeExtraEmails(client.extra_emails ?? [], client.email));
    setExtraPhones(normalizeExtraPhones(client.extra_phones ?? [], client.phone));
    setEditing(false);
  }

  async function handleSave() {
    if (saving) return;
    const emails = extraEmails.map((v) => v.trim()).filter(Boolean);
    const phones = extraPhones.map((v) => v.trim()).filter(Boolean);
    const invalidEmail = [form.email.trim(), ...emails].find(
      (v) => v && !EMAIL_SHAPE.test(v),
    );
    if (invalidEmail) {
      toast.error("Adresse email invalide", { description: invalidEmail });
      return;
    }
    setSaving(true);
    const res = await fetch(`/api/broker/clients/${client.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: form.firstName || null,
        lastName: form.lastName || null,
        companyName: form.companyName || null,
        email: form.email || "",
        phone: form.phone || null,
        extraEmails: emails,
        extraPhones: phones,
        address: form.address || null,
        postalCode: form.postalCode || null,
        city: form.city || null,
        dateOfBirth: form.dateOfBirth || null,
        birthCountry: form.birthCountry || null,
        insuranceType: form.insuranceType || null,
        notes: form.notes || null,
      }),
    }).catch(() => null);

    const result = (await res?.json().catch(() => null)) as
      | { success?: boolean; message?: string }
      | null;
    setSaving(false);

    if (!res?.ok || !result?.success) {
      toast.error("Modification impossible", { description: result?.message });
      return;
    }
    toast.success("Dossier mis à jour.");
    setEditing(false);
    router.refresh();
  }

  const fullAddress =
    [client.address, client.postal_code, client.city].filter(Boolean).join(", ") ||
    null;
  const emails = displayedEmails(client);
  const phones = displayedPhones(client);
  const hasExtras = extraEmails.length > 0 || extraPhones.length > 0;

  return (
    <section
      data-tour="client-info"
      className="rounded-xl border bg-[var(--bg-surface)]"
      style={{ borderColor: "var(--border-1)", boxShadow: "var(--shadow-sm)" }}
    >
      <div
        className="flex items-center justify-between gap-3 border-b px-5 py-3.5"
        style={{ borderColor: "var(--border-1)" }}
      >
        <h2 className="text-[14px] font-semibold tracking-[-0.005em] text-[var(--fg-1)]">
          Informations client
        </h2>
        {canEdit ? (
          editing ? (
            <button
              type="button"
              onClick={reset}
              disabled={saving}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12.5px] font-medium text-[var(--fg-3)] transition-colors hover:bg-[var(--bg-sunken)] disabled:opacity-50"
              style={{ borderColor: "var(--border-1)" }}
            >
              <X className="size-3.5" strokeWidth={2} />
              Annuler
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12.5px] font-medium text-[var(--fg-2)] transition-colors hover:border-[var(--brand-navy-300)] hover:bg-[var(--brand-navy-50)]"
              style={{ borderColor: "var(--border-1)" }}
            >
              <Pencil className="size-3.5" strokeWidth={1.75} />
              Modifier
            </button>
          )
        ) : null}
      </div>

      <div className="px-5 py-3">
        {!editing ? (
          <div className="divide-y" style={{ borderColor: "var(--border-1)" }}>
            <Row
              icon={<Mail className="size-3.5" strokeWidth={1.75} />}
              label={emails.length > 1 ? "Emails" : "Email"}
              value={<ContactValues values={emails} />}
            />
            <Row
              icon={<Phone className="size-3.5" strokeWidth={1.75} />}
              label={phones.length > 1 ? "Téléphones" : "Téléphone"}
              value={<ContactValues values={phones} />}
            />
            <Row
              icon={<MapPin className="size-3.5" strokeWidth={1.75} />}
              label="Adresse"
              value={fullAddress}
            />
            {clientType === "individual" ? (
              <Row
                icon={<Cake className="size-3.5" strokeWidth={1.75} />}
                label="Date de naissance"
                value={formatBirthDate(client.date_of_birth)}
              />
            ) : null}
            {clientType === "individual" ? (
              <Row
                icon={<Globe className="size-3.5" strokeWidth={1.75} />}
                label="Pays de naissance"
                value={client.birth_country}
              />
            ) : null}
            {isCarrier ? null : (
              <Row
                icon={<Tag className="size-3.5" strokeWidth={1.75} />}
                label="Branche"
                value={insuranceTypeLabel(client.insurance_type)}
              />
            )}
            {client.notes ? (
              <div className="py-3">
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--fg-4)]">
                  Notes internes
                </p>
                <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-5 text-[var(--fg-2)]">
                  {client.notes}
                </p>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4 py-1">
            {isNamedByCompany(clientType) ? (
              <div className="space-y-1.5">
                <Label htmlFor="companyName">
                  {isCarrier ? "Nom de la compagnie" : "Raison sociale"}
                </Label>
                <Input
                  id="companyName"
                  value={form.companyName}
                  onChange={(e) => update("companyName", e.target.value)}
                />
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="firstName">Prénom</Label>
                  <Input
                    id="firstName"
                    value={form.firstName}
                    onChange={(e) => update("firstName", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lastName">Nom</Label>
                  <Input
                    id="lastName"
                    value={form.lastName}
                    onChange={(e) => update("lastName", e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <ContactListField
                  id="email"
                  label={extraEmails.length > 0 ? "Emails" : "Email"}
                  type="email"
                  primary={form.email}
                  onPrimaryChange={(value) => update("email", value)}
                  extras={extraEmails}
                  onExtrasChange={setExtraEmails}
                  addLabel="Ajouter un email"
                  removeLabel="Retirer cet email"
                  placeholder="Autre adresse"
                />
                <ContactListField
                  id="phone"
                  label={extraPhones.length > 0 ? "Téléphones" : "Téléphone"}
                  type="tel"
                  primary={form.phone}
                  onPrimaryChange={(value) => update("phone", value)}
                  extras={extraPhones}
                  onExtrasChange={setExtraPhones}
                  addLabel="Ajouter un numéro"
                  removeLabel="Retirer ce numéro"
                  placeholder="Autre numéro"
                />
              </div>
              {hasExtras ? (
                <p className="text-[12px] leading-5 text-[var(--fg-3)]">
                  Le premier de chaque liste est le principal : c’est lui qui
                  figure sur le devoir de conseil et reçoit la demande de
                  signature.
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="address">Adresse</Label>
              <Input
                id="address"
                value={form.address}
                onChange={(e) => update("address", e.target.value)}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="postalCode">Code postal</Label>
                <Input
                  id="postalCode"
                  value={form.postalCode}
                  onChange={(e) => update("postalCode", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="city">Ville</Label>
                <Input
                  id="city"
                  value={form.city}
                  onChange={(e) => update("city", e.target.value)}
                />
              </div>
            </div>

            {clientType === "individual" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="dateOfBirth">Date de naissance</Label>
                  <DateField
                    id="dateOfBirth"
                    value={form.dateOfBirth}
                    onChange={(iso) => update("dateOfBirth", iso)}
                  />
                </div>
                {/* Requis par le devoir de conseil — saisissable ici plutôt que
                    seulement au moment de le générer. */}
                <div className="space-y-1.5">
                  <Label htmlFor="birthCountry">Pays de naissance</Label>
                  <Input
                    id="birthCountry"
                    value={form.birthCountry}
                    onChange={(e) => update("birthCountry", e.target.value)}
                    placeholder="France"
                  />
                </div>
              </div>
            ) : null}

            {isCarrier ? null : (
              <div className="space-y-1.5">
                <Label>Branche d’assurance</Label>
                <Select
                  value={form.insuranceType}
                  onValueChange={(value) => update("insuranceType", value)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Sélectionner une branche" />
                  </SelectTrigger>
                  <SelectContent>
                    {brokerInsuranceTypes.map((type) => (
                      <SelectItem key={type} value={type}>
                        {brokerInsuranceTypeLabels[type]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes internes</Label>
              <Textarea
                id="notes"
                value={form.notes}
                onChange={(e) => update("notes", e.target.value)}
                rows={3}
                placeholder="Notes privées sur le dossier (non transmises au client)."
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="ghost"
                onClick={reset}
                disabled={saving}
              >
                Annuler
              </Button>
              <Button type="button" onClick={handleSave} disabled={saving}>
                {saving ? "Enregistrement…" : "Enregistrer"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
