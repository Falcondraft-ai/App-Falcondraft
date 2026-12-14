-- ============================================================================
-- 0064_broker_client_extra_contacts
--
-- Plusieurs emails et plusieurs téléphones par dossier.
--
-- Un assuré écrit depuis son adresse personnelle ET son adresse pro, appelle
-- depuis son portable ET le fixe du bureau. Jusqu'ici le dossier n'en retenait
-- qu'un de chaque : le reste finissait dans les notes, où rien ne le retrouve.
--
-- `email` et `phone` restent la coordonnée PRINCIPALE — celle qui reçoit le
-- devoir de conseil et la demande de signature. Les autres s'ajoutent dans
-- deux listes :
--
--   * extra_emails : adresses secondaires, en minuscules. Elles comptent pour
--     reconnaître le client partout où l'adresse principale compte déjà
--     (rangement des envois, briefing, « Vos emails », copilote) ;
--   * extra_phones : numéros secondaires, tels que saisis.
--
-- contacts_search est la colonne de RECHERCHE : PostgREST ne sait pas faire un
-- `ilike` dans un tableau. Elle concatène les coordonnées secondaires, plus les
-- chiffres seuls de TOUS les numéros (principal compris), pour que
-- « 0612345678 » retrouve « 06 12 34 56 78 ». Générée, jamais écrite.
--
-- Pas de nouvelle politique : les colonnes héritent de la RLS de la table,
-- cloisonnée par organisation.
-- ============================================================================

alter table public.broker_clients
  add column if not exists extra_emails text[] not null default '{}',
  add column if not exists extra_phones text[] not null default '{}';

-- array_to_string est STABLE (il dépend des fonctions de sortie des types) :
-- une colonne générée exige une expression IMMUTABLE. Sur du text[], le
-- résultat ne dépend d'aucun réglage — d'où cette enveloppe.
create or replace function public.broker_contacts_search(
  primary_phone text,
  emails text[],
  phones text[]
)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(array_to_string(emails, ' '))
    || ' ' || array_to_string(phones, ' ')
    || ' ' || regexp_replace(
      coalesce(primary_phone, '') || '|' || array_to_string(phones, '|'),
      '[^0-9|]',
      '',
      'g'
    )
$$;

alter table public.broker_clients
  add column if not exists contacts_search text
    generated always as (
      public.broker_contacts_search(phone, extra_emails, extra_phones)
    ) stored;
