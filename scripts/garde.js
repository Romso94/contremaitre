// Hook PreToolUse : regarde les commandes que Claude veut lancer dans un projet cadré.
//   commit                  -> refusé si un secret traîne
//   envoi ou mise en ligne  -> refusé sans contrôle à jour ; accord humain demandé au niveau 3
// C'est un garde-fou contre les oublis, pas une barrière contre quelqu'un qui veut passer outre.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { trouverRacine, niveau, chercherSecrets, empreinte, fichierControle } = require('./commun.js');

// Début d'une commande simple, éventuellement lancée par npx et compagnie.
const DEBUT = String.raw`^[\s({]*(?:\w+=\S*\s+)*(?:(?:npx|bunx|pnpx|sudo|(?:npm|pnpm|yarn)\s+(?:dlx|exec))\s+(?:-\S+\s+)*)?`;
const GIT = String.raw`git(?:\.exe)?(?:\s+(?:-[cC]\s+\S+|-\S+))*\s+`;
const COMMIT = new RegExp(`${DEBUT}${GIT}commit\\b`);
const PUBLIER = new RegExp(`${DEBUT}(?:${[
  String.raw`${GIT}push\b`,
  String.raw`gh\s+repo\s+create\b.*--push`,
  String.raw`vercel(?:@\S+)?(?=\s|$)(?!\s+(?:env|login|logout|link|dev|whoami|logs|pull|ls|list|inspect|build|--version|--help)\b)`,
  String.raw`(?:netlify|firebase|wrangler|flyctl|fly|gcloud|serverless|sst|cdk|convex)(?:@\S+)?\s.*\bdeploy\b`,
  String.raw`(?:netlify|firebase|wrangler|flyctl|fly|serverless|sst|cdk|convex)(?:@\S+)?\s+deploy\b`,
  String.raw`supabase\s+(?:db\s+push|functions\s+deploy)\b`,
  String.raw`railway\s+up\b`,
  String.raw`(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:deploy\S*|publish)(?=\s|$)`,
  String.raw`docker\s.*\bpush\b`,
  String.raw`(?:gh-pages|surge)(?:@\S+)?(?=\s|$)`,
  String.raw`az\s+webapp\s+(?:up|deploy)\b`,
  String.raw`clasp\s+(?:push|deploy)\b`,
  String.raw`heroku\s+container:release\b`,
  String.raw`(?:scp|rsync)\s.*\w:`,
].join('|')})`);

// Le texte entre guillemets (message de commit...) n'est pas une commande.
const morceaux = (commande) => commande.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, 'Q').split(/[;&|\n]+/);

function repondre(decision, raison) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: raison },
  }));
  process.exit(0);
}

// « cd appli && git push » et « git -C appli push » visent un autre dossier que le dossier courant.
function racineVisee(commande, cwd) {
  const cibles = [...commande.matchAll(/(?:\bcd|\bSet-Location|\s-C)\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/g)]
    .map((m) => (m[1] ?? m[2] ?? m[3]))
    .map((p) => p.replace(/^~(?=[\\/]|$)/, os.homedir()))
    .map((p) => (process.platform === 'win32' ? p.replace(/^\/([a-z])\//i, '$1:/') : p));
  for (const c of cibles.reverse()) {
    const r = trouverRacine(path.resolve(cwd, c));
    if (r) return r;
  }
  return trouverRacine(cwd);
}

const entree = JSON.parse(fs.readFileSync(0, 'utf8'));
const commande = entree.tool_input?.command ?? '';
const publier = morceaux(commande).some((m) => PUBLIER.test(m));
if (!publier && !morceaux(commande).some((m) => COMMIT.test(m))) process.exit(0);
const racine = racineVisee(commande, entree.cwd ?? process.cwd());
if (!racine) process.exit(0);

try {
  const secrets = chercherSecrets(racine);
  if (secrets.length)
    repondre('deny', `Secret trouvé, rien ne part :\n${secrets.join('\n')}\nSors-le du code, et s'il a déjà été envoyé quelque part, fais-le remplacer. Si c'est une fausse alerte, explique-le à l'utilisateur : lui seul peut lancer la commande dans son terminal.`);
  if (publier) {
    let note = null;
    try { note = JSON.parse(fs.readFileSync(fichierControle(racine), 'utf8')); } catch { /* jamais contrôlé */ }
    if (note?.empreinte !== empreinte(racine))
      repondre('deny', `Pas de contrôle à jour pour ce code. Lance : node "${path.join(__dirname, 'controle.js')}" -- <commande des tests>, dans une commande séparée, puis recommence.`);
    const n = niveau(racine);
    if (n === null) repondre('deny', 'Le niveau (1, 2 ou 3) manque dans securite/cadrage.md. Termine le cadrage avec l\'utilisateur.');
    if (n === 3)
      repondre('ask', 'Application de niveau 3 (données très sensibles). Aucune donnée réelle ne doit y entrer avant une vérification par un professionnel et l\'avis d\'un DPO ou d\'un juriste. Continuer ?');
  }
} catch (e) {
  repondre('deny', `Le contrôle de sécurité n'a pas pu se faire (${e.message}). Règle ce problème avant de continuer.`);
}
