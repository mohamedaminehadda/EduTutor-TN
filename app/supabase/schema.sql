-- À exécuter une fois dans Supabase > SQL Editor.
-- Aucun nom et aucun texte libre d'étudiant ne sont stockés.
create table if not exists public.evenements (
  id bigint generated always as identity primary key,
  cree_le timestamptz not null default now(),
  type text not null check (type in ('question', 'quiz', 'notation')),
  chapitre text,
  notion text,
  reussi boolean not null,
  langue text not null check (langue in ('fr', 'ar', 'tn'))
);

-- Sans politique publique, seule la clé serveur (service_role) peut lire et écrire.
alter table public.evenements enable row level security;

-- Platinum : mini-étude d'utilité. Identifiant aléatoire créé dans le navigateur, aucun nom ni e-mail.
-- Le seul texte libre est le commentaire facultatif du questionnaire (300 caractères, consigne : rien de personnel).
create table if not exists public.retours_etude (
  id bigint generated always as identity primary key,
  cree_le timestamptz not null default now(),
  participant text not null check (participant ~ '^[A-Za-z0-9-]{8,64}$'),
  type text not null check (type in ('reponse', 'questionnaire')),
  langue text not null check (langue in ('fr', 'ar', 'tn')),
  donnees jsonb not null
);

alter table public.retours_etude enable row level security;
