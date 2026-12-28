# ContremAItre

**L'IA fait le travail, ContremAItre surveille le chantier.** Par [DACIM](https://dacim.fr).

Vous créez un outil pour votre entreprise avec Claude Code. L'IA écrit vite un code qui marche, mais elle
ne vous demande pas toujours qui pourra le voir, quelles données vont dedans, ni ce qui se passe si elles fuitent.

Contremaître lui fait poser ces questions, avancer par petits lots, et s'arrêter quand un contrôle ne passe pas.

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

## Ce qu'il fait

1. **Il vous interroge** avant de coder : le besoin, les personnes, les données, les risques
2. **Il découpe** le projet en lots, que vous essayez un par un
3. **Il teste les interdits** : un inconnu, ou un collègue, peut-il lire ce qui ne le regarde pas ?
4. **Il bloque** l'envoi des clés et mots de passe qu'il reconnaît dans le code, et les commandes de mise en ligne
   courantes quand le contrôle n'est pas à jour

## Installer

Il vous faut [Claude Code](https://code.claude.com/docs), [Node.js](https://nodejs.org) et [Git](https://git-scm.com).

Dans Claude Code, tapez ces deux lignes, l'une après l'autre :

```
/plugin marketplace add Romso94/contremaitre
/plugin install dacim@dacim
```

Puis fermez et rouvrez Claude Code.

## S'en servir

Ouvrez Claude Code dans le dossier de votre projet, vide ou déjà commencé, et tapez :

```
/dacim:appli je veux un outil pour suivre mes devis
```

Répondez aux questions avec vos mots. Vos réponses sont rangées dans `securite/cadrage.md`, un fichier que vous
pouvez relire et montrer à votre informaticien.

N'y mettez pas de vraies données de clients pendant la construction : demandez des données inventées.

## Ce qu'il ne fait pas

- **Il ne garantit pas que votre application est sans faille.** Il évite des erreurs courantes. Il ne remplace
  pas la vérification par quelqu'un d'extérieur, surtout avant d'y mettre des données de clients
- Il ne vous rend pas conforme au RGPD
- Il ne reconnaît pas toutes les formes de mots de passe, ni toutes les façons de mettre en ligne. Les blocages valent pour les commandes lancées par Claude Code, dans un projet déjà cadré. Ils ne voient pas ce
  que vous lancez vous-même, ni les secrets déjà envoyés dans l'historique du projet
- Sans Node.js, les blocages ne fonctionnent pas

## Vos données

Le guide n'envoie rien à DACIM. Le contrôle des dépendances interroge les services publics de npm ou de Python.
Votre conversation, elle, passe par Claude, comme d'habitude.

## Une question ?

Ce guide est fait par [DACIM](https://dacim.fr), agence de cybersécurité et d'IA dans le Val-de-Marne. On peut vous
aider à le prendre en main, ou vérifier votre application avant sa mise en service.

Licence [MIT](LICENSE).
