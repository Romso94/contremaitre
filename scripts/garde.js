// Hook PreToolUse : regarde les commandes que Claude veut lancer dans un projet cadré.
//   commit                  -> refusé si un secret traîne
//   envoi ou mise en ligne  -> refusé sans contrôle à jour ; accord humain demandé au niveau 3
//   effacement sans retour  -> accord humain demandé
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
// Ce qui efface sans retour : base remise à zéro, service supprimé, historique ou dossier écrasé.
// ponytail: liste des commandes courantes, et lecture du seul script lancé ; un effacement plus caché ou par un serveur MCP passe.
const EFFACER = new RegExp(`${DEBUT}(?:${[
  String.raw`${GIT}(?:push\s(?:.*\s)?(?:--(?:force|delete|mirror|prune)\S*|-\w*[fd]\w*|[+:]\S+)(?=\s|$)|reset\s.*--hard\b|clean\s.*-\w*f)`,
  String.raw`prisma\s+(?:migrate\s+reset|db\s+push\s.*--(?:force-reset|accept-data-loss))\b`,
  String.raw`(?:php\s+)?artisan\s+(?:migrate:(?:fresh|refresh|reset)|db:wipe)\b`,
  String.raw`(?:rails|rake)\s+db:(?:drop|reset)\b`,
  String.raw`python3?\s+manage\.py\s+flush\b`,
  String.raw`dropdb\s`,
  String.raw`docker(?:\s+|-)compose\s.*\bdown\s.*(?:-v|--volumes)\b`,
  String.raw`docker\s+(?:volume\s+(?:rm|prune)|system\s+prune\s.*--volumes)\b`,
  String.raw`terraform\s+destroy\b`,
  String.raw`(?:supabase|railway|vercel|netlify|heroku|flyctl|fly|firebase|gcloud|aws|az|gh|wrangler|neonctl|neon|doctl|scw|turso)(?:@\S+)?\s(?:.*\s)?(?:\S+:)?(?:delete|destroy|reset|rm|remove)(?![\w:])`,
  String.raw`curl(?:\.exe)?\s.*(?:-X|--request)[\s=]*DELETE\b`,
  String.raw`(?:Invoke-RestMethod|Invoke-WebRequest|irm|iwr)\s.*-Method\s+Delete\b`,
  String.raw`(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?\S*(?:reset|drop|wipe)\S*(?=\s|$)`,
].join('|')})`, 'i');
const CLIENT_SQL = new RegExp(`${DEBUT}(?:psql|mysql|mariadb|sqlite3|sqlcmd|prisma|supabase|wrangler|turso)(?:\\.exe)?(?=\\s|$)`, 'i');
const SQL_EFFACE = /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA)|TRUNCATE|DELETE\s+FROM\s+[^\s;]+\s*(?:;|["']|$))/i;
const SUPPRIMER = new RegExp(`${DEBUT}(?:rm\\s+(?:.*\\s)?(?:-\\w*r\\w*|--recursive)(?=\\s|$)|(?:Remove-Item|ri|rm|del)\\s.*-Recurse\\b|(?:rmdir|rd|del)\\s.*/s\\b)`, 'i');
const SUPPRIMER_FICHIER = new RegExp(`${DEBUT}(?:rm|del|erase|ri|unlink|Remove-Item|shred|truncate)\\s`, 'i');
// Un seul fichier suffit à tout perdre : la base, sa sauvegarde, les clés.
const PRECIEUX = /(?:\.(?:db|sqlite3?|mdb|accdb|sql|dump|bak)(?:-wal|-shm)?\*?|(?:^|[\\/])\.env(?!\.example)[\w.]*)$/i;
// Ce qu'une commande refabrique : l'effacer ne perd rien.
const REFABRIQUE = /^(?:node_modules|\.next|\.nuxt|\.svelte-kit|\.turbo|\.cache|\.vite|dist|build|out|coverage|__pycache__|\.pytest_cache|\.venv|venv)$/;
const SCRIPT = new RegExp(`${DEBUT}(?:node|tsx|ts-node|bun|deno|python3?|py)(?:\\.exe)?\\s`, 'i');
const CODE_EFFACE = /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA)|TRUNCATE\s+(?:TABLE\s+)?\w|DELETE\s+FROM\s+["'`\w.]+\s*(?:[;"'`)]|$)|(?:unlink|rm|rmdir)(?:Sync)?\s*\(|deleteMany\s*\(\s*(?:\{\s*\})?\s*\)|os\.remove\s*\(|shutil\.rmtree\s*\()/im;
// Un script de remplissage vide souvent la base avant de la remplir : on lit le fichier lancé, ou le code donné en ligne.
function scriptEfface(m) {
  if (!SCRIPT.test(m.brut) || /\s--test\b/.test(m.brut)) return false;
  if (/\s(?:-e|-c|--eval)\s/.test(m.brut)) return CODE_EFFACE.test(m.texte);
  const f = m.args.find((a) => /\.(?:[cm]?[jt]s|py)$/i.test(a));
  if (!f || /\.(?:test|spec)\./i.test(f)) return false;
  // Écrit puis lancé dans la même commande : le fichier n'existe pas encore, son code est dans la commande.
  if (CODE_EFFACE.test(commande)) return true;
  return m.chemins(f).some((p) => {
    try { return trouverRacine(path.dirname(p)) && CODE_EFFACE.test(fs.readFileSync(p, 'utf8')); } catch { return false; }
  });
}
function efface(m, tous) {
  if (scriptEfface(m)) return true;
  if (EFFACER.test(m.brut)) return true;
  if (SQL_EFFACE.test(m.texte) && tous.some((x) => CLIENT_SQL.test(x.brut))) return true;
  const cibles = m.args.flatMap((a) => a.split(',')).filter((c) => c && !/^-|^\/[sqf]$/i.test(c));
  if (SUPPRIMER_FICHIER.test(m.brut) && cibles.some((c) => PRECIEUX.test(c))) return true;
  if (!SUPPRIMER.test(m.brut)) return false;
  return !cibles.length || !cibles.every((c) => REFABRIQUE.test(c.replace(/[\\/]+$/, '').split(/[\\/]/).pop()) && m.chemins(c).every(trouverRacine));
}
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
    const dossiers = candidats().map((d) => (c ? resoudre(d, c[1]) : d));
    sortie.push({ texte: rendre(texte), brut: texte, args: texte.trim().split(/\s+/).slice(1).map(rendre), dossiers, chemins: (p) => dossiers.map((d) => resoudre(d, p)) });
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
  const accords = [];
  for (const racine of aPublier) {
    const n = niveau(racine);
    if (n === null) repondre('deny', 'Le niveau (1, 2 ou 3) manque dans securite/cadrage.md. Termine le cadrage avec l\'utilisateur.');
    if (n === 3)
      accords.push('Application de niveau 3 (données très sensibles). Aucune donnée réelle ne doit y entrer avant une vérification par un professionnel et l\'avis d\'un DPO ou d\'un juriste.');
  }
  // Le projet visé peut être ailleurs que le dossier courant : « rm -rf mon-appli » depuis le dossier du dessus.
  const effacements = tous.filter((m) => efface(m, tous));
  if (racines(effacements).size || effacements.some((m) => m.args.flatMap((a) => a.split(',')).some((a) => m.chemins(a).some(trouverRacine))))
    accords.push('Cette commande efface ou écrase, sans retour possible. N\'acceptez que si vous savez ce qui va disparaître et qu\'une copie existe ailleurs. Dans le doute, refusez et demandez à Claude ce qui sera perdu.');
  if (accords.length) repondre('ask', `${accords.join('\n')}\nContinuer ?`);
} catch (e) {
  repondre('deny', `Le contrôle de sécurité n'a pas pu se faire (${e.message}). Règle ce problème avant de continuer.`);
}
