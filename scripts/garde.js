// Hook PreToolUse : regarde les commandes que Claude veut lancer dans un projet cadré.
//   commit                  -> refusé si un secret traîne
//   envoi ou mise en ligne  -> refusé sans contrôle à jour ; accord humain demandé au niveau 3
// C'est un garde-fou contre les oublis, pas une barrière contre quelqu'un qui veut passer outre.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { trouverRacine, niveau, chercherSecrets, empreinte, fichierControle } = require('./commun.js');

// Début d'une commande simple, éventuellement précédée de mots du shell, de npx et compagnie, ou d'un chemin.
const DEBUT = String.raw`^[\s({]*(?:(?:\w+=\S*|then|do|else|env|time|command|exec|sudo)\s+)*(?:(?:npx|bunx|pnpx|(?:npm|pnpm|yarn)\s+(?:dlx|exec))\s+(?:-\S+\s+)*)?(?:\S*[\\/])?`;
const GIT = String.raw`git(?:\.exe)?(?:\s+(?:-[cC]\s+\S+|-\S+))*\s+`;
const COMMIT = new RegExp(`${DEBUT}${GIT}commit\\b`, 'i');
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
].join('|')})`, 'i');
// Un envoi se lance seul : on tolère seulement de changer de dossier et d'afficher, sans écrire de fichier.
const NEUTRE = /^[\s({]*(?:cd|Set-Location|echo|tail|head)(?=\s|$)(?!.*(?:[<>`]|\$\())/is;

// Découpe en commandes simples et suit le dossier de chacune. Le texte entre guillemets (message de commit...)
// n'est pas une commande, sauf derrière bash -c ou powershell -Command.
function morceaux(commande, cwd) {
  const textes = [];
  const rendre = (t) => t.replace(/\x01(\d+)\x01/g, (_, n) => textes[n]);
  const resoudre = (base, p) => {
    const q = rendre(p).replace(/^~(?=[\\/]|$)/, os.homedir());
    return path.resolve(base, process.platform === 'win32' ? q.replace(/^\/([a-z])(?=\/|$)/i, '$1:/') : q);
  };
  const plat = commande.replace(/\\\r?\n/g, ' ').replace(/\d?>&\d|\d?>\s*(?:\/dev\/null|\$null)/g, ' ').replace(/"((?:\\.|[^"\\])*)"|'([^']*)'/g, (_, a, b) => `\x01${textes.push(a ?? b) - 1}\x01`);
  const sortie = [];
  let dossier = cwd;
  let incertain = false;
  const vus = new Set([cwd]);
  const candidats = () => (incertain ? [...vus] : [dossier]);
  for (const texte of plat.split(/[;&|\n]+/).filter((t) => t.trim())) {
    const interne = texte.match(/^\s*(?:\S*[\\/])?(?:bash|sh|zsh|pwsh|powershell)(?:\.exe)?\s.*?-(?:l?c|Command)\s+\x01(\d+)\x01/i);
    if (interne) {
      for (const d of candidats()) sortie.push(...morceaux(textes[interne[1]], d));
      continue;
    }
    const cd = texte.match(/^[\s({]*(?:cd|Set-Location)\s+(?:\/d\s+)?(\S+)/i);
    // Cible incertaine (« cd - », variable, dossier pas encore créé) : on contrôle ensuite tous les dossiers possibles.
    if (cd) {
      const cibles = candidats().map((d) => resoudre(d, cd[1])).filter((d) => fs.existsSync(d));
      if (cibles.length) dossier = cibles[0];
      else incertain = true;
      cibles.forEach((d) => vus.add(d));
    }
    const c = texte.match(/\bgit\S*\s+(?:-\S+\s+)*?-C\s+(\S+)/);
    sortie.push({ texte: rendre(texte), brut: texte, dossiers: candidats().map((d) => (c ? resoudre(d, c[1]) : d)) });
  }
  return sortie;
}

function repondre(decision, raison) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: raison },
  }));
  process.exit(0);
}

const entree = JSON.parse(fs.readFileSync(0, 'utf8'));
const commande = entree.tool_input?.command ?? '';
const tous = morceaux(commande, entree.cwd ?? process.cwd());
const envois = tous.filter((m) => PUBLIER.test(m.brut));
// Un sous-shell « (cd x) » ne déplace pas la suite : dans ce cas, le dossier de départ est contrôlé aussi.
const depart = commande.includes('(') ? [entree.cwd ?? process.cwd()] : [];
const racines = (l) => new Set((l.length ? [...l.flatMap((m) => m.dossiers), ...depart] : []).map(trouverRacine).filter(Boolean));
const aPublier = racines(envois);

try {
  for (const racine of racines(tous.filter((m) => PUBLIER.test(m.brut) || COMMIT.test(m.brut)))) {
    const publier = aPublier.has(racine);
    const secrets = chercherSecrets(racine, publier);
    if (secrets.length)
      repondre('deny', `Secret trouvé, rien ne part :\n${secrets.join('\n')}\nSors-le du code, et s'il a déjà été envoyé quelque part, fais-le remplacer. Si c'est une fausse alerte, explique-le à l'utilisateur : lui seul peut lancer la commande dans son terminal.`);
    if (!publier) continue;
    if (tous.some((m) => !PUBLIER.test(m.brut) && !NEUTRE.test(m.texte)))
      repondre('deny', 'Lance l\'envoi ou la mise en ligne seul, dans une commande séparée : le reste de cette commande peut modifier le code après le contrôle.');
    let note = null;
    try { note = JSON.parse(fs.readFileSync(fichierControle(racine), 'utf8')); } catch { /* jamais contrôlé */ }
    if (note?.empreinte !== empreinte(racine))
      repondre('deny', `Pas de contrôle à jour pour ce code. Lance : node "${path.join(__dirname, 'controle.js')}" -- <commande des tests>, dans une commande séparée, puis recommence.`);
  }
  // Après tous les refus possibles, pour qu'un accord ne masque pas un refus.
  for (const racine of aPublier) {
    const n = niveau(racine);
    if (n === null) repondre('deny', 'Le niveau (1, 2 ou 3) manque dans securite/cadrage.md. Termine le cadrage avec l\'utilisateur.');
    if (n === 3)
      repondre('ask', 'Application de niveau 3 (données très sensibles). Aucune donnée réelle ne doit y entrer avant une vérification par un professionnel et l\'avis d\'un DPO ou d\'un juriste. Continuer ?');
  }
} catch (e) {
  repondre('deny', `Le contrôle de sécurité n'a pas pu se faire (${e.message}). Règle ce problème avant de continuer.`);
}
