// Contrôle d'un lot : secrets, dépendances, tests. Usage : node controle.js -- npm test
// S'il passe, il note l'empreinte du code ; garde.js l'exige avant un envoi ou une mise en ligne.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { CADRAGE, trouverRacine, niveau, depot, fichiers, chercherSecrets, aRelire, accesNonTestes, aDemander, empreinte, fichierControle } = require('./commun.js');

const echec = (msg) => { console.error(`\nCONTRÔLE REFUSÉ\n${msg}`); process.exit(1); };

const racine = trouverRacine(process.cwd());
if (!racine) echec(`Aucun ${CADRAGE} ici : l'application n'est pas encore cadrée.`);
const i = process.argv.indexOf('--');
const mots = i > 0 ? process.argv.slice(i + 1) : [];
const tests = mots.length > 1 ? mots.map((m) => (/\s/.test(m) ? `"${m}"` : m)).join(' ') : (mots[0] ?? '');
if (!tests) echec('Commande de tests manquante. Exemple : node controle.js -- npm test');

console.log('1/4 Secrets');
let secrets, tous, dep, depart;
try {
  depart = empreinte(racine);
  secrets = chercherSecrets(racine, true);
  dep = depot(racine);
  tous = fichiers(dep);
} catch (e) { echec(e.message); }
if (secrets.length) echec(secrets.join('\n'));

console.log('2/4 Dépendances');
const reserves = [];
const dossiers = (nom) => tous.filter((f) => path.basename(f) === nom).map((f) => path.dirname(f));
const verrous = dossiers('package-lock.json');
for (const d of verrous) {
  const r = spawnSync('npm audit --omit=dev --json', { cwd: path.join(dep, d), shell: true, encoding: 'utf8', maxBuffer: 1 << 28 });
  let bilan;
  try { bilan = JSON.parse(r.stdout); } catch { /* traité juste après */ }
  if (!bilan?.vulnerabilities) echec(`Dépendances de « ${d} » non vérifiées : npm n'a pas répondu. Vérifier la connexion et relancer.`);
  const graves = Object.values(bilan.vulnerabilities).filter((v) => ['high', 'critical'].includes(v.severity));
  if (graves.length)
    echec(`Failles hautes ou critiques dans les dépendances de « ${d} » :\n${graves.map((v) => `${v.name} (${v.severity}) : ${v.fixAvailable ? 'une correction existe' : 'aucune correction connue'}`).join('\n')}`);
}
for (const d of dossiers('package.json'))
  if (!verrous.includes(d) && !verrous.includes('.')) reserves.push(`dépendances de « ${d} » non contrôlées : pas de package-lock.json`);
const requis = dossiers('requirements.txt');
if (requis.length && spawnSync('pip-audit --version', { shell: true }).status !== 0)
  reserves.push('dépendances Python non contrôlées : pip-audit absent');
else
  for (const d of requis)
    if (spawnSync('pip-audit -r requirements.txt', { cwd: path.join(dep, d), shell: true, stdio: 'inherit' }).status !== 0)
      echec(`Dépendances Python de « ${d} » : faille connue, ou pip-audit en erreur (voir ci-dessus).`);
for (const nom of ['pyproject.toml', 'Pipfile', 'composer.json', 'Gemfile', 'go.mod', 'pom.xml'])
  if (dossiers(nom).length) reserves.push(`dépendances de ${nom} non contrôlées`);

console.log('3/4 Construction');
// Des tests au vert n'empêchent pas une application de ne plus se construire.
let paquet;
try { paquet = JSON.parse(fs.readFileSync(path.join(racine, 'package.json'), 'utf8')); } catch { /* pas un projet Node */ }
if (paquet?.scripts?.build && spawnSync('npm run build', { cwd: racine, shell: true, stdio: 'inherit' }).status !== 0)
  echec('L\'application ne se construit pas : elle ne pourrait pas être mise en ligne (voir ci-dessus).');

console.log(`4/4 Tests : ${tests}`);
const { faux, requete } = accesNonTestes(racine);
if (!faux.length && !requete && niveau(racine) !== 1)
  reserves.push('aucun test n\'envoie de vraie requête à l\'application : les accès interdits ne sont pas prouvés');
if (faux.length)
  echec(`Les accès ne sont pas vraiment testés : la base ou la connexion est remplacée par une fausse dans ${faux.join(', ')}, et aucun test n'envoie de vraie requête.\nLancer l'application sur une base d'essai, se connecter avec de vrais comptes d'essai, et vérifier les refus.`);
if (spawnSync(tests, { cwd: racine, shell: true, stdio: 'inherit' }).status !== 0) echec('Les tests ne passent pas.');

// Seul le code vérifié depuis le début compte.
if (empreinte(racine) !== depart)
  echec('Des fichiers ont changé pendant le contrôle. Ranger dans .gitignore ce que la construction ou les tests produisent, puis relancer.');
fs.writeFileSync(fichierControle(racine), JSON.stringify({ empreinte: depart, tests, reserves, date: new Date().toISOString() }));
console.log('\nCONTRÔLE PASSÉ pour le code actuel. Toute modification du code demande un nouveau contrôle.');
for (const r of reserves) console.log(`RÉSERVE : ${r}`);
for (const r of aRelire(racine)) console.log(`À RELIRE : ${r}`);
// Dit ici, au moment où l'IA s'apprête à conclure : lue seulement dans le guide, cette étape était sautée.
if (niveau(racine) !== 1)
  console.log(`
LOT PAS ENCORE TERMINÉ. Si ce lot touche aux accès, aux données ou aux envois, avant le bilan et le commit :
1. lance un sous-agent neuf (outil Agent ou Task). Donne-lui securite/cadrage.md, la demande de l'utilisateur mot pour mot et la
   liste des fichiers modifiés, pas tes conclusions. Demande-lui : comment lire ou modifier ce qui est interdit, avec la requête
   exacte ; ce que l'utilisateur ne pourra pas faire alors qu'il l'a demandé ; un même chiffre
   qui diffère d'un écran à l'autre ; ce qui abîmerait une base déjà remplie.
2. essaie chaque piste sur l'application, corrige, relance ce contrôle.
3. écris dans le bilan une ligne « Œil neuf » : ce qui a été trouvé, ou « pas fait » et pourquoi.`);
// En dernier : ce qui est lu en dernier est ce qui est fait.
const questions = aDemander(racine);
if (questions.length)
  console.log(`
QUESTIONS JAMAIS TRANCHÉES par l'utilisateur :
${questions.map((q) => `À DEMANDER : ${q}`).join('\n')}
Termine ta réponse par un titre « À décider » : une à trois de ces questions, les plus urgentes, chacune avec le choix que tu
proposes et pourquoi. Réponse reçue : mets le cadrage à jour et retire la ligne.`);
