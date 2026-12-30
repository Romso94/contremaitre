# ContremAItre

**L'IA fait le travail, ContremAItre surveille le chantier.** Par [DACIM](https://dacim.fr).

Vous créez un outil pour votre entreprise avec Claude Code, sans savoir coder ? L'IA va vite, mais elle oublie
souvent de demander qui pourra voir vos données. Contremaître l'oblige à poser la question, et à vérifier son travail.

![1 : vous racontez. 2 : l'IA fabrique. 3 : vous essayez, et si ça cloche, on corrige. 4 : c'est en ligne. Contremaître surveille chaque étape : il questionne, « pour vous seul, ou toute l'équipe ? », il vérifie, « stop, un mot de passe traîne ! », il vous fait essayer, et il contrôle la sortie.](docs/schema.png)

## Installer

Il vous faut [Claude Code](https://code.claude.com/docs), [Node.js](https://nodejs.org) et [Git](https://git-scm.com).
Dans Claude Code, tapez ces deux lignes, l'une après l'autre :

```
/plugin marketplace add Romso94/contremaitre
/plugin install contremaitre@dacim
```

Puis fermez et rouvrez Claude Code.

## S'en servir

Ouvrez Claude Code dans le dossier de votre projet, et dites ce que vous voulez avec vos mots :

> Je veux un outil pour suivre mes clients et mes devis.

Contremaître se lance en général tout seul. S'il ne se présente pas, tapez `/contremaitre:appli` avant votre demande.

Répondez aux questions, puis essayez ce que l'IA fabrique, étape par étape. **Pendant la construction, utilisez des clients inventés**, jamais les vrais.

## Quand il vous arrête

| Il voit | Il fait |
|---|---|
| Un mot de passe ou une clé dans le code | Il bloque l'enregistrement et l'envoi |
| Du code modifié depuis la dernière vérification | Il bloque la mise en ligne |
| Une commande qui efface pour de bon | Il attend votre accord |
| Des données très sensibles : santé, banque, mineurs | Il demande l'avis d'un professionnel de la sécurité et d'un juriste avant d'y mettre de vraies données |

## Ce qu'il ne fait pas

- **Il ne garantit pas une application sans faille.** Il évite des erreurs courantes, et n'en voit pas d'autres.
- Il ne remplace ni une vérification extérieure, ni un juriste pour le RGPD.
- Il ne surveille pas ce que vous lancez vous-même, en dehors de Claude Code.
- Il a été essayé sous Windows, sur des projets fictifs. Pas encore sur Mac ni Linux.

Contremaître n'envoie rien à DACIM. Votre conversation passe par Claude, comme d'habitude.

## Une question ?

[DACIM](https://dacim.fr), agence de cybersécurité et d'IA dans le Val-de-Marne, peut vous aider à le prendre en main
ou vérifier votre application avant son ouverture.

<details>
<summary>Pour votre informaticien : fichiers, mise à jour, sources</summary>

**Fichiers**
- `skills/appli/SKILL.md` : les questions, la méthode et les règles que Claude suit
- `scripts/garde.js` : les blocages, avant chaque commande de Claude Code, dans un projet déjà cadré. Sans Node.js, ils ne fonctionnent pas
- `scripts/controle.js` : secrets, failles connues des dépendances (interroge npm ou Python), construction, tests
- `securite/cadrage.md`, créé dans le projet : les réponses et le niveau de sensibilité, de 1 à 3

La garde reconnaît les commandes et les secrets courants, pas tous. En cas de fausse alerte, lancez la commande dans votre terminal.
Aucune dépendance. Tests : `node --test tests/garde.test.js`

**Mettre à jour**

```
claude plugin marketplace update dacim
claude plugin update contremaitre@dacim
```

**Retirer** : `claude plugin uninstall contremaitre@dacim`. Vos projets ne sont pas touchés.

**Sources**, reformulées pour une petite entreprise. Aucun de ces organismes n'a relu ou approuvé Contremaître :
[OWASP Top 10 2025](https://owasp.org/Top10/2025/),
[OWASP pour les applications d'IA](https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/) et
[pour les agents d'IA](https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/),
[ANSSI, IA générative](https://cyber.gouv.fr/sites/default/files/document/Recommandations_de_s%C3%A9curit%C3%A9_pour_un_syst%C3%A8me_d_IA_g%C3%A9n%C3%A9rative.pdf),
[OpenSSF](https://best.openssf.org/Security-Focused-Guide-for-AI-Code-Assistant-Instructions),
[ENISA, projet de septembre 2026](https://www.enisa.europa.eu/sites/default/files/2026-09/ENISA%20Technical%20Advisory-AI-assisted-software-development-draft.pdf).

</details>

Licence [MIT](LICENSE).
