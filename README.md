# ContremAItre

**L'IA fait le travail, ContremAItre surveille le chantier.** Par [DACIM](https://dacim.fr).

Vous créez un outil pour votre entreprise avec Claude Code. L'IA écrit vite un code qui marche, mais elle
ne vous demande pas toujours qui pourra le voir, quelles données vont dedans, ni ce qui se passe si elles fuitent.

Contremaître lui fait poser ces questions, avancer par petits lots, et s'arrêter quand un contrôle ne passe pas.
Pas besoin de savoir coder : vous répondez avec vos mots.

```mermaid
flowchart TD
    A["Votre idée"] --> B["Contremaître vous interroge<br/>Qui s'en sert ? Avec quelles données ?"]
    B --> C["Vous validez le résumé"]
    C --> D["L'IA construit un lot"]
    D --> E{"Contremaître<br/>contrôle"}
    E -- "Refusé : l'IA corrige" --> D
    E -- "Accepté" --> F["Vous essayez le lot"]
    F -- "Lot suivant" --> D
    F -- "Dernier lot" --> G["Mise en service"]
    classDef vous fill:#E8EEF6,stroke:#3C5A82,color:#1D2B3C
    classDef garde fill:#23395A,stroke:#FF8C1A,stroke-width:3px,color:#F7F6F2
    class A,C,F,G vous
    class B,E garde
```

**Son objectif** : que votre application fasse ce dont vous avez besoin, sans laisser traîner les données de vos clients.

[Installer](#installer) · [S'en servir](#sen-servir) · [Ce qu'il bloque](#ce-quil-bloque) · [Ses limites](#ses-limites) · [Ses sources](#ses-sources)

## Ce qu'il fait

1. **Il vous interroge** avant de coder : le besoin, les personnes, les données, les risques
2. **Il découpe** le projet en lots, que vous essayez un par un
3. **Il teste les interdits** : un inconnu, ou un collègue, peut-il lire ce qui ne le regarde pas ?
4. **Il contrôle** chaque lot, et bloque un envoi ou une mise en ligne quand quelque chose ne va pas

Si votre application utilise une IA, il ajoute des questions et des règles : ce qu'elle lit, ce qu'elle a le droit de
faire, qui valide, et ce qui se passe le jour où elle se fait piéger par un mail ou un document.

## Installer

Il vous faut [Claude Code](https://code.claude.com/docs), [Node.js](https://nodejs.org) et [Git](https://git-scm.com).

Dans Claude Code, tapez ces deux lignes, l'une après l'autre :

```
/plugin marketplace add Romso94/contremaitre
/plugin install contremaitre@dacim
```

Puis fermez et rouvrez Claude Code.

## S'en servir

Ouvrez Claude Code dans le dossier de votre projet, vide ou déjà commencé, et dites ce que vous voulez :

```
/contremaitre:appli je veux un outil pour suivre mes clients et mes devis
```

Voici à quoi ressemble la suite, pour six commerciaux et leur gérant :

| Étape | Ce qui se passe |
|---|---|
| Les questions | Qui voit quoi ? Accès depuis l'extérieur ? Si la liste des clients fuite, que se passe-t-il ? |
| Le cadrage | Un résumé à valider, avec les droits de chacun : un commercial voit ses clients, le gérant voit tout |
| Lot 1 | La connexion et les rôles. Test : un commercial ne peut pas ouvrir la page du gérant |
| Lots suivants | Les clients, puis les devis, puis la vue du gérant, un par un |
| Mise en service | Sauvegarde, restauration essayée, et une liste de points à vérifier avant d'ouvrir |

Vos réponses sont rangées dans `securite/cadrage.md`, un fichier que vous pouvez relire et montrer à votre
informaticien. Pour reprendre plus tard, retapez `/contremaitre:appli` dans le même dossier.

**N'y mettez pas de vraies données de clients pendant la construction** : demandez des données inventées.

### Trois niveaux, selon vos données

| Niveau | Exemple | Ce que ça change |
|---|---|---|
| 1 | Un calcul de surface, sans aucune donnée sur des personnes | Les contrôles de base |
| 2 | Des noms, des mails, des devis, ou un accès par internet | Une vérification extérieure est conseillée avant d'ouvrir à des clients |
| 3 | Santé, banque, mineurs, ou une IA qui note des personnes | Aucune donnée réelle avant l'avis d'un professionnel de la sécurité et d'un juriste |

## Ce qu'il bloque

Seulement dans un projet déjà cadré, et pour les commandes lancées par Claude Code :

- **un enregistrement (commit)** quand il reconnaît une clé ou un mot de passe dans le code
- **un envoi ou une mise en ligne** quand le code a changé depuis le dernier contrôle, ou qu'un secret traîne dans un
  commit pas encore envoyé
- **un effacement sans retour** (base remise à zéro, dossier ou service supprimé) attend votre accord. Il reconnaît les
  commandes courantes, pas toutes
- **au niveau 3**, toute mise en ligne attend en plus votre accord

Le contrôle d'un lot cherche les secrets et les failles connues des dépendances, construit l'application, puis lance les tests. Il signale aussi,
sans bloquer, des morceaux de code souvent dangereux à relire.

En cas de fausse alerte, vous gardez la main : lancez vous-même la commande dans votre terminal.

## Ses limites

- **Il ne garantit pas que votre application est sans faille.** Il évite des erreurs courantes. Il ne remplace
  pas la vérification par quelqu'un d'extérieur, surtout avant d'y mettre des données de clients
- Il ne vous rend pas conforme au RGPD
- Il ne reconnaît pas toutes les formes de mots de passe, ni toutes les façons de mettre en ligne
- Il ne voit pas ce que vous lancez vous-même, ni les secrets déjà envoyés dans l'historique du projet
- Sans Node.js, les blocages ne fonctionnent pas
- Il a été essayé sur des projets fictifs, sous Windows. Il est prévu pour Mac et Linux, mais n'y a pas encore été essayé

## Vos données

Contremaître n'envoie rien à DACIM. Le contrôle des dépendances interroge les services publics de npm ou de Python.
Votre conversation, elle, passe par Claude, comme d'habitude.

## Ses sources

- [OWASP Top 10 2025](https://owasp.org/Top10/2025/) : les dix grandes familles de failles des applications web
- [OWASP Top 10 pour les applications d'IA, 2026](https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/)
- [OWASP Top 10 pour les agents d'IA, 2026](https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/)
- [Recommandations de sécurité pour un système d'IA générative](https://cyber.gouv.fr/sites/default/files/document/Recommandations_de_s%C3%A9curit%C3%A9_pour_un_syst%C3%A8me_d_IA_g%C3%A9n%C3%A9rative.pdf), ANSSI, 2024
- [Guide OpenSSF pour les consignes données aux IA qui codent](https://best.openssf.org/Security-Focused-Guide-for-AI-Code-Assistant-Instructions), 2025
- [Avis technique de l'ENISA sur le développement assisté par IA](https://www.enisa.europa.eu/sites/default/files/2026-09/ENISA%20Technical%20Advisory-AI-assisted-software-development-draft.pdf), projet de septembre 2026

Les règles sont reformulées et triées pour une petite entreprise. Aucun de ces organismes n'a relu ou approuvé Contremaître,
et le suivre ne vaut pas audit.

## Mettre à jour ou retirer

Dans un terminal :

```
claude plugin marketplace update dacim
claude plugin update contremaitre@dacim
claude plugin uninstall contremaitre@dacim
```

Les deux premières lignes mettent à jour, la troisième retire Contremaître. Vos projets ne sont pas touchés.

## Pour votre informaticien

- `skills/appli/SKILL.md` : les questions, la méthode et les règles que Claude suit
- `scripts/garde.js` : les blocages, lancés avant chaque commande. `scripts/controle.js` : le contrôle d'un lot
- Aucune dépendance. Tests : `node --test tests/garde.test.js`

## Une question ?

Contremaître est fait par [DACIM](https://dacim.fr), agence de cybersécurité et d'IA dans le Val-de-Marne. On peut vous
aider à le prendre en main, ou vérifier votre application avant sa mise en service.

Licence [MIT](LICENSE).
