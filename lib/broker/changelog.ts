/**
 * « Quoi de neuf » du CRM courtier — affiché une fois par profil à la première
 * ouverture qui suit une mise à jour (components/broker/whats-new-dialog.tsx).
 *
 * Écrit pour le cabinet, pas pour nous : ce que le courtier peut FAIRE de plus,
 * dans ses mots, sans aucun détail technique. La première entrée est la plus
 * récente ; changer son `id` suffit à la présenter de nouveau à chacun.
 */
export type ChangelogKind = "new" | "improved" | "fixed";

/**
 * Une étape de la visite guidée qui accompagne une note (components/broker/
 * product-tour.tsx). `route` emmène sur la page où se trouve la nouveauté —
 * `client` = la fiche ouverte, sinon le premier dossier du portefeuille ;
 * `target` désigne l'élément à éclairer par son attribut `data-tour`. Sans
 * cible trouvée (droits en lecture seule, boîte non connectée, mobile), la
 * carte s'affiche au centre : l'explication reste valable.
 */
export type TourStep = {
  route?: { kind: "path"; path: string } | { kind: "client" };
  target?: string;
  title: string;
  body: string;
  /** Précision secondaire, affichée à part (ex. le cas du nouvel Outlook). */
  tip?: string;
};

export type ChangelogEntry = {
  id: string;
  date: string;
  title: string;
  items: { kind: ChangelogKind; title: string; description: string }[];
  /** Visite guidée proposée depuis la note. */
  tour?: TourStep[];
};

export const changelogKindLabels: Record<ChangelogKind, string> = {
  new: "Nouveau",
  improved: "Amélioré",
  fixed: "Corrigé",
};

export const courtierChangelog: ChangelogEntry[] = [
  {
    id: "2026-12-14",
    date: "14 décembre 2026",
    title: "Vos demandes de décembre sont en ligne",
    items: [
      {
        kind: "new",
        title: "Glissez un email depuis Outlook",
        description:
          "Faites glisser un message de votre Outlook n’importe où sur la fiche client : il est rangé dans « Emails du dossier » avec ses pièces jointes, et se relit en un clic. Avec le nouvel Outlook, glissez-le d’abord sur votre bureau, puis du bureau vers la fiche.",
      },
      {
        kind: "new",
        title: "Glissez un dossier entier dans la fiche client",
        description:
          "Déposez un dossier de votre ordinateur, ou plusieurs fichiers à la fois, n’importe où sur la fiche client. Vérifiez la catégorie proposée pour chaque pièce, puis importez le tout en un clic. Le bouton « Un dossier » fait la même chose sans glisser.",
      },
      {
        kind: "new",
        title: "Plusieurs emails et téléphones par client",
        description:
          "Dans Informations client → Modifier, ajoutez autant d’adresses et de numéros que nécessaire. Le premier reste le principal : c’est lui qui figure sur le devoir de conseil. Un email venant de n’importe laquelle de ces adresses est rangé dans le bon dossier, et la recherche retrouve un client par chacun de ses numéros.",
      },
    ],
    tour: [
      {
        route: { kind: "client" },
        target: "client-info",
        title: "Plusieurs emails et téléphones",
        body: "Cliquez sur « Modifier » : sous l’email et sous le téléphone, « + Ajouter » crée une ligne de plus. Le premier reste le principal, c’est lui qui figure sur le devoir de conseil et reçoit la demande de signature.",
        tip: "Un email venant de n’importe laquelle de ces adresses est rangé dans ce dossier.",
      },
      {
        route: { kind: "client" },
        target: "client-documents",
        title: "Glissez un dossier entier",
        body: "Déposez un dossier de votre ordinateur, ou plusieurs fichiers à la fois, n’importe où sur la fiche. Chaque pièce reçoit une catégorie que vous pouvez corriger, puis tout s’importe en un clic.",
        tip: "Sans glisser : « Un dossier » ouvre votre explorateur.",
      },
      {
        route: { kind: "client" },
        target: "client-emails",
        title: "Glissez un email depuis Outlook",
        body: "Faites glisser un message de votre Outlook sur la fiche : il arrive ici avec ses pièces jointes, et se relit en un clic.",
        tip: "Avec le nouvel Outlook, glissez-le d’abord sur votre bureau, puis du bureau vers la fiche.",
      },
      {
        route: { kind: "path", path: "/courtier/emails" },
        target: "mailbox-list",
        title: "Ou depuis Vos emails",
        body: "Faites glisser un message de Vos emails sur le dossier du client : il y est rangé aussitôt. Le dossier de l’expéditeur vous est proposé en premier.",
      },
      {
        target: "account-menu",
        title: "Revoir cette visite",
        body: "Les nouveautés restent dans le menu de votre compte, rubrique « Nouveautés ». La visite peut s’y relancer à tout moment.",
      },
    ],
  },
  {
    // « -2 » : une première version de cette note (avec l'import de fichiers
    // email, retiré depuis) a été en ligne quelques heures — ceux qui l'ont vue
    // doivent voir la version finale.
    id: "2026-09-28-2",
    date: "28 septembre 2026",
    title: "Vos demandes de la semaine sont en ligne",
    items: [
      {
        kind: "new",
        title: "Un devoir de conseil au nom de chaque société",
        description:
          "Chaque courtier émet désormais ses devoirs de conseil sous sa propre société : en-tête, logo, n° ORIAS et mentions légales en pied de chaque page. Vérifiez et complétez chaque fiche dans Paramètres → Mentions légales.",
      },
      {
        kind: "new",
        title: "Les bons documents joints à chaque envoi",
        description:
          "Le document d’entrée en relation et les mentions d’information joints à l’email du devoir de conseil sont propres à chaque société. Déposez-les une fois dans Paramètres → Mentions légales.",
      },
      {
        kind: "new",
        title: "Vos emails envoyés rangés dans les dossiers",
        description:
          "Ce que vous écrivez à un client apparaît automatiquement dans son dossier, à côté de ce qu’il vous envoie — y compris vos échanges des six derniers mois.",
      },
      {
        kind: "new",
        title: "Un onglet « Envoyés » dans Vos emails",
        description:
          "Vos emails affiche désormais vos messages reçus et vos messages envoyés, chacun dans son onglet.",
      },
      {
        kind: "new",
        title: "Rangez un email d’un glisser-déposer",
        description:
          "Dans Vos emails, faites glisser un message — reçu ou envoyé — sur le dossier du client : il y est rangé aussitôt. Le dossier du correspondant vous est proposé en premier.",
      },
      {
        kind: "improved",
        title: "Emails du dossier : Tous, Reçus, Envoyés",
        description:
          "Dans chaque dossier, affichez toute la conversation, seulement ce que le client vous a écrit, ou seulement ce que vous lui avez envoyé.",
      },
      {
        kind: "new",
        title: "Créer un client à partir d’un document",
        description:
          "Dans Importer des clients, déposez directement un PDF, une photo, un Word ou un Excel — plus besoin de le compresser en .zip. L’assistant lit la pièce et prépare le dossier. Accessible aussi depuis « Nouveau dossier ».",
      },
      {
        kind: "new",
        title: "Supprimer un document ou un contrat en un geste",
        description:
          "Une corbeille apparaît sur chaque ligne de la page Documents et des listes de contrats, avec une confirmation avant toute suppression.",
      },
      {
        kind: "fixed",
        title: "Devoir de conseil : plus aucun texte superposé",
        description:
          "Les devis aux garanties détaillées s’étalent désormais proprement sur plusieurs pages. Pensez à régénérer les devoirs de conseil déjà créés.",
      },
      {
        kind: "fixed",
        title: "Franchises reprises en entier",
        description:
          "Les franchises longues d’un devis ne sont plus coupées en cours de phrase.",
      },
      {
        kind: "improved",
        title: "Un CRM plus rapide",
        description:
          "Les pages s’ouvrent plus vite : l’application fonctionne désormais au plus près de vos données.",
      },
      {
        kind: "improved",
        title: "Le nom du cabinet toujours lisible",
        description:
          "La barre de recherche ne masque plus le nom du cabinet en haut de l’écran, quelle que soit la taille de la fenêtre.",
      },
    ],
  },
];
