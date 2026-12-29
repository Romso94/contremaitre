// Fonctions partagées par garde.js (bloque) et controle.js (contrôle). Node seul, aucune dépendance.
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Windows : ne jamais lancer un git.exe ou un npm.cmd déposé dans le projet.
process.env.NoDefaultCurrentDirectoryInExePath = '1';

// Un projet est suivi quand ce fichier existe : ailleurs, le plugin ne bloque rien.
const CADRAGE = 'securite/cadrage.md';

function trouverRacine(depart) {
  for (let d = path.resolve(depart); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, CADRAGE))) return d;
    if (d === path.dirname(d)) return null;
  }
}

function niveau(racine) {
  const m = fs.readFileSync(path.join(racine, CADRAGE), 'utf8').match(/^niveau\s*:\s*([123])\b/im);
  return m ? Number(m[1]) : null;
}

// Ce que le cadrage laisse ouvert : la liste « À préciser », et toute autre ligne qui dit « à préciser », « à confirmer » ou « à choisir ».
function aDemander(racine) {
  const texte = fs.readFileSync(path.join(racine, CADRAGE), 'utf8');
  const trouve = /^h[ée]bergement\s*:\s*[^\s<]/im.test(texte) ? [] : ['Où l\'application tournera une fois finie (ligne « hébergement: » absente du cadrage)'];
  let ouvert = false;
  for (const brut of texte.split(/\r?\n/)) {
    const l = /à (?:préciser|confirmer|choisir)/i.test(brut) ? brut.trim() : brut;
    if (/^#/.test(l)) ouvert = /^#+\s*à préciser/i.test(l);
    else if ((ouvert ? /^[-*]\s+\S/ : /à (?:préciser|confirmer|choisir)/i).test(l) && !/^[-*]\s+(?:<|\[x\]|(?:rien|aucune?)\b)/i.test(l))
      trouve.push(l.replace(/^[-*]\s+/, '').replace(/^\||\|\s*$/g, '').trim());
  }
  return trouve;
}

const gitBrut = (dossier, ...args) =>
  execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], { cwd: dossier, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const git = (...a) => gitBrut(...a).toString('utf8');
const liste = (...a) => git(...a).split('\0').filter(Boolean);

// Le dépôt git entier, même si l'application n'en occupe qu'un sous-dossier : c'est lui qui part.
function depot(racine) {
  try { return path.resolve(git(racine, 'rev-parse', '--show-toplevel').trim()); } catch {
    throw new Error('pas de dépôt git ici : lancer « git init » seul, puis recommencer');
  }
}

// Tout ce que git enverrait : fichiers suivis et nouveaux, sauf ceux de .gitignore.
function fichiers(dep) {
  return [...new Set(liste(dep, 'ls-files', '-co', '--exclude-standard', '-z'))].filter((f) => {
    const s = fs.statSync(path.join(dep, f), { throwIfNoEntry: false });
    if (s?.isDirectory()) throw new Error(`dépôt git imbriqué dans ${f} : son contenu échappe au contrôle, garder un seul dépôt`);
    return s?.isFile();
  }).sort();
}

// Valeurs d'exemple entières (« your_password », « <mdp> », « ${MDP} »), jamais un simple morceau de mot.
const FACTICE = /^(?:x+|\*+|\.+|<[^>]*>|\$\{[^}]*\}|\$\w+|\{\{?[^}]*\}\}?|%\w+%|(?:(?:your|votre|my|mon|user|db|change|me|here|ici|example|exemple|password|passwd|motdepasse|mot_de_passe|pass|secret)[-_]?)+)$/i;
const SCAN_TEST = /(?:^|\/)(?:tests?|__tests__|spec|e2e)\/|\.(?:test|spec)\.\w+$/i;

// [nom, motif, filtre facultatif (correspondance, fichier, contenu) => vrai si c'est bien un secret]
const MOTIFS = [
  ['clé privée', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----(?:\\n|\s)*[A-Za-z0-9+/]{40}/g],
  ['clé AWS', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, (m) => !m[0].endsWith('EXAMPLE')],
  ['clé Anthropic', /\bsk-ant-[\w-]{20,}/g],
  ['clé OpenAI', /\bsk-(?=[\w-]*\d)(?=[\w-]*[A-Z])[\w-]{32,}/g],
  ['clé Stripe', /\b[sr]k_live_[A-Za-z0-9]{16,}/g],
  ['jeton GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{50,})/g],
  ['jeton GitLab', /\bglpat-[\w-]{20,}/g],
  ['jeton Slack', /\bxox[abprs]-[A-Za-z0-9-]{20,}/g],
  ['clé SendGrid', /\bSG\.[\w-]{16,}\.[\w-]{16,}/g],
  ['clé Brevo', /\bxkeysib-[\w-]{20,}/g],
  // Même forme pour une clé Gemini (secrète) et une clé web Firebase (publique par conception).
  ['clé Google', /\bAIza[\w-]{35}/g, (m, f, contenu) => {
    const autour = contenu.slice(Math.max(0, m.index - 200), m.index + 300);
    const ligne = contenu.slice(contenu.lastIndexOf('\n', m.index) + 1, m.index);
    return /gemini|genai|google_api/i.test(ligne) || !/firebase|authDomain/i.test(autour);
  }],
  ['clé secrète Supabase', /\bsb_secret_[\w-]{16,}/g],
  ['clé service_role Supabase', /\beyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g, (m) => {
    try { return JSON.parse(Buffer.from(m[1], 'base64url').toString()).role === 'service_role'; } catch { return false; }
  }],
  // Un hôte sans point (localhost, db, postgres) est une base locale ou Docker.
  ['mot de passe de base de données',
    /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?):\/\/[^\s:@/'"]*:([^\s@'"]+)@([^\s:/'"?]+)/g,
    (m) => !FACTICE.test(m[1]) && m[2].includes('.') && m[2] !== '127.0.0.1'],
  ['mot de passe de base de données', /\bPassword=([^;"'\s]{6,});/gi, (m) => !FACTICE.test(m[1])],
  // ponytail: exige un chiffre, pour ne pas bloquer les libellés d'écran ; un mot de passe sans chiffre passe.
  ['mot de passe écrit dans le code',
    /(?:password|passwd|pwd|pass|secret|mot_?de_?passe|mdp)["']?\s*[:=]\s*(["'])((?=[^"'\s]*\d)[^"'\s]{8,})\1/gi,
    (m, f) => !SCAN_TEST.test(f) && !FACTICE.test(m[2])],
  ['secret exposé au navigateur',
    /\b(?:NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC)_\w*(?:SECRET|SERVICE_ROLE|PRIVATE_KEY)\w*/g],
];

function texte(contenu) {
  if (contenu[0] === 0xff && contenu[1] === 0xfe) return contenu.toString('utf16le'); // « > » de Windows PowerShell
  return contenu.subarray(0, 8000).includes(0) ? '' : contenu.toString('utf8');
}

function analyser(f, contenu, trouves) {
  const nom = path.basename(f);
  if (/^\.env(\..+)?$/.test(nom) && !/\.(example|exemple|sample|template)$/.test(nom))
    trouves.add(`${f} : fichier de secrets absent de .gitignore, ou déjà suivi par git`);
  const t = texte(contenu);
  for (const [type, motif, filtre] of MOTIFS)
    for (const m of t.matchAll(motif))
      if (!filtre || filtre(m, f, t)) trouves.add(`${f}:${t.slice(0, m.index).split('\n').length} : ${type}`);
}

// Contenu complet de chaque fichier des commits, branches et étiquettes pas encore envoyés.
// Avec plusieurs dépôts distants, on ne sait pas lequel a déjà reçu quoi : tout est relu.
function objetsSortants(dep) {
  const unSeul = git(dep, 'remote').trim().split('\n').length === 1;
  const noms = new Map();
  for (const l of git(dep, 'rev-list', '--objects', '--all', ...(unSeul ? ['--not', '--remotes'] : [])).split('\n')) {
    const i = l.indexOf(' ');
    if (i > 0 && l.length > i + 1) noms.set(l.slice(0, i), l.slice(i + 1));
  }
  if (!noms.size) return [];
  const flux = execFileSync('git', ['cat-file', '--batch'], { cwd: dep, input: [...noms.keys()].join('\n') + '\n', maxBuffer: 1 << 30 });
  const sortie = [];
  for (let i = 0; i < flux.length;) {
    const fin = flux.indexOf(10, i);
    const [sha, type, taille] = flux.toString('utf8', i, fin).split(' ');
    const n = Number(taille);
    if (!Number.isInteger(n)) throw new Error('historique git illisible');
    if (type === 'blob') sortie.push([noms.get(sha), flux.subarray(fin + 1, fin + 1 + n)]);
    i = fin + 1 + n + 1;
  }
  return sortie;
}

// Ne renvoie jamais la valeur trouvée : elle finirait dans la conversation.
// Avec « sortants », regarde aussi les commits pas encore envoyés. L'historique déjà en ligne n'est pas relu.
function chercherSecrets(racine, sortants = false) {
  const dep = depot(racine);
  const trouves = new Set();
  for (const f of fichiers(dep)) analyser(f, fs.readFileSync(path.join(dep, f)), trouves);
  // Un commit envoie la version préparée par « git add », qui peut différer du fichier sur le disque.
  for (const f of new Set(liste(dep, 'diff', '--name-only', '-z'))) {
    const avant = new Set();
    try { analyser(f, gitBrut(dep, 'show', `:${f}`), avant); } catch { continue; }
    for (const a of avant) trouves.add(`${a} (version préparée par git : relancer « git add »)`);
  }
  if (sortants)
    for (const [f, contenu] of objetsSortants(dep)) {
      const avant = new Set();
      analyser(f, contenu, avant);
      for (const a of avant) trouves.add(`${a} (dans un commit pas encore envoyé : le sortir de l'historique local et remplacer la clé)`);
    }
  return [...trouves];
}

// Code souvent dangereux, à relire : signalé sans bloquer, car certains usages sont légitimes.
// ponytail: quelques motifs, ligne par ligne ; pour une vraie analyse, semgrep ou une relecture humaine.
const A_RELIRE = [
  ['règle Firebase ouverte à tous', /allow\s+[\w\s,]+:\s*if\s+true\b/],
  ['règle Supabase ouverte à tous', /\b(?:using|with\s+check)\s*\(\s*true\s*\)/i],
  ['protection RLS désactivée', /disable\s+row\s+level\s+security/i],
  ['texte affiché sans être neutralisé', /dangerouslySetInnerHTML|\bv-html\s*=|\.innerHTML\s*\+?=(?!=)|\|\s*safe\b|\{@html\b/],
  ['code exécuté à partir d\'un texte', /(?<![\w.])eval\s*\(|\bnew\s+Function\s*\(|\bpickle\.loads?\s*\(|\bshell\s*=\s*True\b/],
  ['requête SQL assemblée avec du texte', /(?:\bf["']|`)\s*(?:select\b.*\bfrom|insert\s+into|update\b.*\bset|delete\s+from)\b.*(?:\$\{|\{\w)|["']\s*(?:select\b.*\bfrom|insert\s+into|update\b.*\bset|delete\s+from)\b.*["']\s*\+/i],
  ['tous les sites autorisés à appeler l\'application', /Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*|\borigin\s*:\s*["']\*["']/i],
  ['vérification du certificat coupée', /rejectUnauthorized\s*:\s*false|\bverify\s*=\s*False\b|NODE_TLS_REJECT_UNAUTHORIZED/],
  ['hasard prévisible pour un secret', /(?:token|secret|session|password|mdp|jeton)\w*\s*[:=].*Math\.random/i],
  ['mode de développement', /\bdebug\s*=\s*True\b/],
  ['mot de passe de compte écrit dans le code', /\b(?:hash|hashSync|hashpw|generate_password_hash|make_password|password_hash)\s*\(\s*b?["'`]/],
];
// Dans les tests, un seul motif : la base ou la connexion remplacée par une fausse.
const FAUX_TEST = [['test sur une fausse base ou une fausse connexion, il ne prouve pas que l\'accès est refusé',
  /\b(?:vi|jest)\.(?:do)?mock\(\s*["'][^"']*(?:prisma|supabase|firebase|mongoose|drizzle|auth|session|\bdb\b|database)|@?\bpatch\(\s*["'][^"']*(?:\bdb\b|database|auth|session)/i]];

function aRelire(racine) {
  const dep = depot(racine);
  const vus = [];
  for (const f of fichiers(dep)) {
    if (!/\.(?:[cm]?[jt]sx?|vue|svelte|astro|html?|py|php|rb|sql|rules|jinja2?|ejs)$/i.test(f)) continue;
    texte(fs.readFileSync(path.join(dep, f))).split('\n').forEach((ligne, i) => {
      if (ligne.length > 2000) return; // code minifié
      for (const [nom, motif] of SCAN_TEST.test(f) ? FAUX_TEST : A_RELIRE) if (motif.test(ligne)) vus.push(`${f}:${i + 1} : ${nom}`);
    });
  }
  return vus;
}

// Une base ou une connexion remplacée par une fausse, et aucun test qui envoie une vraie requête : les accès ne sont pas testés.
// ponytail: reconnaît les façons courantes d'envoyer une requête ; un simple appel suffit, la qualité du test reste à relire.
const VRAIE_REQUETE = /\bfetch\s*\(|\bsupertest\b|\.inject\s*\(|\.goto\s*\(|\baxios\b|\bTestClient\b|\btest_client\b|\b(?:requests|httpx)\.\w+\s*\(|\bself\.client\.\w+\s*\(/;
// Renvoie { faux: tests sur du faux sans vraie requête, requete: au moins un test envoie une vraie requête }.
function accesNonTestes(racine) {
  const dep = depot(racine);
  const tests = fichiers(dep).filter((f) => SCAN_TEST.test(f) && /\.(?:[cm]?[jt]sx?|py)$/i.test(f))
    .map((f) => [f, texte(fs.readFileSync(path.join(dep, f)))]);
  const requete = tests.some(([, t]) => VRAIE_REQUETE.test(t));
  return { requete, faux: requete ? [] : tests.filter(([, t]) => FAUX_TEST[0][1].test(t)).map(([f]) => f) };
}

// Empreinte du code : si un fichier change après le contrôle, le contrôle ne vaut plus.
// Le cadrage n'en fait pas partie : on le met à jour à chaque fin de lot, et le niveau est relu à chaque fois.
function empreinte(racine) {
  const dep = depot(racine);
  const h = createHash('sha256');
  for (const f of fichiers(dep))
    if (path.resolve(dep, f) !== path.resolve(racine, CADRAGE))
      h.update(f + '\0').update(createHash('sha256').update(fs.readFileSync(path.join(dep, f))).digest());
  return h.digest('hex');
}

const fichierControle = (racine) => path.resolve(racine, git(racine, 'rev-parse', '--git-path', 'dacim-controle.json').trim());

module.exports = { CADRAGE, trouverRacine, niveau, depot, fichiers, chercherSecrets, aRelire, accesNonTestes, aDemander, empreinte, fichierControle };
