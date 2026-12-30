// node --test tests/*.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const S = path.join(__dirname, '..', 'scripts');

function projet(niveau = 2) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dacim-'));
  execFileSync('git', ['init', '-q'], { cwd: d });
  if (niveau !== null) {
    fs.mkdirSync(path.join(d, 'securite'));
    fs.writeFileSync(path.join(d, 'securite', 'cadrage.md'), `# Cadrage\n\nniveau: ${niveau}\n`);
  }
  return d;
}
const ecrire = (d, f, t) => fs.writeFileSync(path.join(d, f), t);
function garde(cwd, command) {
  const r = spawnSync('node', [path.join(S, 'garde.js')], { input: JSON.stringify({ cwd, tool_input: { command } }), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : { permissionDecision: null };
}
const decision = (...a) => garde(...a).permissionDecision;
const controle = (cwd, ...cmd) => spawnSync('node', [path.join(S, 'controle.js'), '--', ...cmd], { cwd, encoding: 'utf8' });
const FAUSSE = 'sk_' + 'live_' + 'a1B2c3D4e5F6g7H8i9';

test('un projet non cadré n\'est jamais gêné', () => {
  const d = projet(null);
  ecrire(d, 'a.js', FAUSSE);
  assert.equal(decision(d, 'git commit -m x'), null);
});

test('un secret bloque le commit sans être recopié', () => {
  const d = projet();
  assert.equal(decision(d, 'git commit -m x'), null);
  ecrire(d, 'a.js', `const k = "${FAUSSE}"`);
  const r = garde(d, 'git add . && git commit -m x');
  assert.equal(r.permissionDecision, 'deny');
  assert.match(r.permissionDecisionReason, /a\.js:1/);
  assert.ok(!r.permissionDecisionReason.includes(FAUSSE));
});

test('.env : bloqué, puis accepté une fois ignoré ; .env.example accepté', () => {
  const d = projet();
  ecrire(d, '.env', 'X=1');
  ecrire(d, '.env.example', 'X=');
  assert.equal(decision(d, 'git commit -m x'), 'deny');
  ecrire(d, '.gitignore', '.env\n');
  assert.equal(decision(d, 'git commit -m x'), null);
});

test('clé Supabase : service_role bloquée, anon acceptée', () => {
  const jeton = (role) => ['{"alg":"HS256"}', JSON.stringify({ role })].map((x) => Buffer.from(x).toString('base64url')).join('.') + '.sig';
  const d = projet();
  ecrire(d, 'a.js', jeton('anon'));
  assert.equal(decision(d, 'git commit -m x'), null);
  ecrire(d, 'a.js', jeton('service_role'));
  assert.equal(decision(d, 'git commit -m x'), 'deny');
});

test('adresse de base : réelle bloquée, locale ou variable acceptée', () => {
  const d = projet();
  ecrire(d, 'a.js', 'postgres://u:p@localhost/x\npostgres://u:${MDP}@db.exemple.fr/x');
  assert.equal(decision(d, 'git commit -m x'), null);
  ecrire(d, 'a.js', 'postgres://u:' + 'Tr0ub4dor@db.boutique.fr/x');
  assert.equal(decision(d, 'git commit -m x'), 'deny');
});

test('publier exige un contrôle à jour', () => {
  const d = projet();
  assert.equal(decision(d, 'git push'), 'deny');
  assert.equal(controle(d, 'node', '--version').status, 0);
  assert.equal(decision(d, 'git push'), null);
  assert.equal(decision(d, 'npx vercel --prod'), null);
  ecrire(d, 'b.js', '1');
  assert.equal(decision(d, 'git push'), 'deny');
});

test('des tests en échec ne valident rien', () => {
  const d = projet();
  assert.notEqual(controle(d, 'git', 'commande-inconnue').status, 0);
  assert.equal(decision(d, 'git push'), 'deny');
});

test('niveau 3 : accord humain, même après contrôle', () => {
  const d = projet(3);
  controle(d, 'node', '--version');
  assert.equal(decision(d, 'git push'), 'ask');
});

test('commandes reconnues, y compris depuis un autre dossier', () => {
  const d = projet();
  for (const c of ['git push origin main', 'vercel', 'firebase deploy', 'npx wrangler pages deploy dist', 'npm run deploy', 'supabase db push'])
    assert.equal(decision(d, c), 'deny', c);
  for (const c of ['git status', 'vercel env ls', 'vercel dev', 'npm test', 'git log'])
    assert.equal(decision(d, c), null, c);
  assert.equal(decision(os.tmpdir(), `cd "${d}" && git push`), 'deny');
  assert.equal(decision(os.tmpdir(), `git -C "${d}" push`), 'deny');
});

const G = (d, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...a], { cwd: d, encoding: 'utf8', stdio: 'pipe' });

test('un secret retiré du fichier mais encore préparé par git reste bloqué', () => {
  const d = projet();
  ecrire(d, 'a.js', FAUSSE);
  G(d, 'add', '.');
  ecrire(d, 'a.js', 'propre');
  assert.equal(decision(d, 'git commit -m x'), 'deny');
  fs.rmSync(path.join(d, 'a.js'));
  assert.equal(decision(d, 'git commit -m x'), 'deny');
  G(d, 'add', '-A');
  assert.equal(decision(d, 'git commit -m x'), null);
});

test('dépôt imbriqué refusé, dépôt parent contrôlé, absence de dépôt expliquée', () => {
  const d = projet();
  fs.mkdirSync(path.join(d, 'web'));
  execFileSync('git', ['init', '-q'], { cwd: path.join(d, 'web') });
  ecrire(d, 'web/a.js', '1');
  assert.match(garde(d, 'git commit -m x').permissionDecisionReason, /imbriqué/);

  const p = projet(null);
  fs.mkdirSync(path.join(p, 'app/securite'), { recursive: true });
  ecrire(p, 'app/securite/cadrage.md', 'niveau: 2');
  ecrire(p, 'ailleurs.js', FAUSSE);
  assert.equal(decision(path.join(p, 'app'), 'git commit -m x'), 'deny');

  const s = fs.mkdtempSync(path.join(os.tmpdir(), 'dacim-'));
  fs.mkdirSync(path.join(s, 'securite'));
  ecrire(s, 'securite/cadrage.md', 'niveau: 2');
  assert.match(garde(s, 'git init && git add . && git commit -m x').permissionDecisionReason, /git init/);
});

test('mettre le cadrage à jour ne périme pas le contrôle', () => {
  const d = projet();
  controle(d, 'node', '--version');
  fs.appendFileSync(path.join(d, 'securite', 'cadrage.md'), '- [x] Lot 1');
  assert.equal(decision(d, 'git push'), null);
});

test('publications courantes reconnues, mots voisins ignorés', () => {
  const d = projet();
  for (const c of ['gh repo create app --private --source=. --push', 'npx gh-pages -d dist', 'npx surge dist', 'npx convex deploy',
    'az webapp up', 'clasp push', 'scp -r dist moi@serveur:/var/www', 'git -c x=y push', 'npx vercel@latest --prod', 'npm run build && vercel --prod', 'npm run deploy:prod'])
    assert.equal(decision(d, c), 'deny', c);
  for (const c of ['git commit -m "add push notifications"', 'git commit -m "vercel deploy; git push"', 'git stash push -m wip', 'git log --grep push',
    'git config push.autoSetupRemote true', 'npm install @vercel/analytics', 'cat vercel.json', 'curl https://a.vercel.app', 'rsync -a dist sauvegarde'])
    assert.equal(decision(d, c), null, c);
});

test('mots de passe et clés courants reconnus, exemples acceptés', () => {
  const d = projet();
  for (const c of ['const DB_PASSWORD = "Dacim-Prod-2026!"', "pass: 'Hunter2Prod'", 'Server=x;Password=Zebre123;', 'SG.' + 'a'.repeat(22) + '.' + 'b'.repeat(43),
    'AIza' + 'a1'.repeat(17) + 'b', '-----BEGIN PRIVATE KEY-----\n' + 'MIIE'.repeat(12)]) {
    ecrire(d, 'a.js', c);
    assert.equal(decision(d, 'git commit -m x'), 'deny', c);
  }
  ecrire(d, 'a.js', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(FAUSSE, 'utf16le')]));
  assert.equal(decision(d, 'git commit -m x'), 'deny', 'UTF-16');
  for (const c of ['postgresql://user:password@host:5432/dbname', 'mongodb+srv://USER:PASSWORD@cluster0.mongodb.net/', 'postgres://app:app@postgres:5432/app',
    '-----BEGIN PRIVATE KEY-----\\n...', 'password: "Mot de passe oublié ?"', 'const password = req.body.password', 'password: process.env.MDP2',
    'firebaseConfig = { apiKey: "AIza' + 'a1'.repeat(17) + 'b" }']) {
    ecrire(d, 'a.js', c);
    assert.equal(garde(d, 'git commit -m x').permissionDecisionReason, undefined, c);
  }
});

test('commande de tests avec espaces, et réserve quand rien n\'est vérifié', () => {
  const d = projet();
  fs.mkdirSync(path.join(d, 'mes tests'));
  ecrire(d, 'mes tests/a.js', 'process.exit(0)');
  ecrire(d, 'pyproject.toml', '');
  const r = controle(d, 'node', 'mes tests/a.js');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /RÉSERVE.*pyproject/);
});

test('envoi mêlé à une modification, écritures détournées, plusieurs projets', () => {
  const d = projet();
  controle(d, 'node', '--version');
  for (const c of ['git push', 'git push 2>&1 | tail -5', 'echo envoi && git push', 'GIT push'])
    assert.equal(decision(d, c), null, c);
  assert.equal(decision(d, 'echo 1 && sed -i s/a/b/ x.js && git push'), 'deny');
  for (const c of ['echo "x" > b.js && git push', 'echo "$(date > b.js)" && git push', 'git add -f .env && git push'])
    assert.equal(decision(d, c), 'deny', c);
  assert.equal(decision(d, '(cd /) && git push && echo'), null);
  assert.equal(decision(os.tmpdir(), 'git push'), null);
  const e = projet();
  for (const c of ['git \\\n push', 'bash -c "git push"', 'powershell -Command "git push"', 'env A=1 git push', '/usr/bin/git push', 'if true; then git push; fi'])
    assert.equal(decision(e, c), 'deny', c);
  for (const c of [`(cd "${d}") && git push`, 'cd - && git push', 'cd "$INCONNU" && git push'])
    assert.equal(decision(e, c), 'deny', c);
  assert.equal(decision(d, `git push && cd "${e}" && git push`), 'deny');
  assert.equal(decision(d, `cd "${e}" && git push && cd "${d}"`), 'deny');
});

test('un secret resté dans un commit local bloque l\'envoi', () => {
  const d = projet();
  ecrire(d, 'a.js', FAUSSE);
  G(d, 'add', '.'); G(d, 'commit', '-qm', '1');
  ecrire(d, 'a.js', 'propre');
  G(d, 'add', '.'); G(d, 'commit', '-qm', '2');
  assert.equal(decision(d, 'git commit -m x'), null);
  const r = garde(d, 'git push');
  assert.match(r.permissionDecisionReason, /pas encore envoyé/);
  assert.ok(!r.permissionDecisionReason.includes(FAUSSE));
});

test('exemptions étroites : Gemini à côté de Firebase, mots de passe contenant « secret »', () => {
  const d = projet();
  const cle = 'AIza' + 'a1'.repeat(17) + 'b';
  for (const c of [`// firebase\nGEMINI_API_KEY=${cle}`, 'postgres://u:MonSecret2026@db.boutique.fr/x', 'postgres://u:$ecret2026!@db.boutique.fr/x']) {
    ecrire(d, 'a.txt', c);
    assert.equal(decision(d, 'git commit -m x'), 'deny', c);
  }
  ecrire(d, 'a.txt', `VITE_FIREBASE_API_KEY=${cle}\npostgres://u:your_password@db.exemple.fr/x`);
  assert.equal(decision(d, 'git commit -m x'), null);
});

test('un fichier modifié pendant les tests invalide le contrôle', () => {
  const d = projet();
  ecrire(d, 't.js', "require('fs').writeFileSync('neuf.js', '1')");
  const r = controle(d, 'node', 't.js');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /changé pendant/);
});

test('envoi : .env d\'un ancien commit, autre branche, fusion, deuxième dépôt distant', () => {
  const prepare = () => { const d = projet(); G(d, 'checkout', '-qb', 'main'); G(d, 'add', '.'); G(d, 'commit', '-qm', '0'); return d; };
  const refuse = (d) => assert.match(garde(d, 'git push --all').permissionDecisionReason, /pas encore envoyé/);

  const a = prepare();
  ecrire(a, '.env', 'X=1'); G(a, 'add', '.'); G(a, 'commit', '-qm', '1'); G(a, 'rm', '-q', '.env'); G(a, 'commit', '-qm', '2');
  refuse(a);

  const b = prepare();
  G(b, 'checkout', '-qb', 'essai'); ecrire(b, 'é a.js', FAUSSE); G(b, 'add', '.'); G(b, 'commit', '-qm', '1'); G(b, 'checkout', '-q', 'main');
  refuse(b);

  const c = prepare();
  G(c, 'checkout', '-qb', 'essai'); G(c, 'commit', '-q', '--allow-empty', '-m', 'e'); G(c, 'checkout', '-q', 'main');
  G(c, 'merge', '-q', '--no-ff', '--no-commit', 'essai'); ecrire(c, 'm.js', FAUSSE); G(c, 'add', '.'); G(c, 'commit', '-qm', 'fusion');
  G(c, 'rm', '-q', 'm.js'); G(c, 'commit', '-qm', 'retrait');
  refuse(c);

  const distant = fs.mkdtempSync(path.join(os.tmpdir(), 'dacim-')); G(distant, 'init', '-q', '--bare');
  G(c, 'remote', 'add', 'origin', distant); G(c, 'push', '-q', 'origin', '--all');
  controle(c, 'node', '--version');
  assert.equal(decision(c, 'git push'), null, 'déjà envoyé : plus relu');
  G(c, 'remote', 'add', 'autre', distant + '-2');
  refuse(c);
});

test('dossier introuvable au milieu : dernier dossier connu et départ contrôlés', () => {
  const d = projet();
  assert.equal(decision(os.tmpdir(), `cd "${d}" && cd "$INCONNU" && git push`), 'deny');
  const ailleurs = fs.mkdtempSync(path.join(os.tmpdir(), 'dacim-'));
  assert.equal(decision(d, `cd "${ailleurs}" && cd - && bash -c "git push"`), 'deny', 'même derrière bash -c');
});

test('code à relire signalé sans bloquer, usages voisins ignorés', () => {
  const d = projet();
  const mauvais = ['allow read, write: if true;', 'create policy p on t using (true);', 'el.innerHTML = nom', 'eval(texte)',
    'db.query(`SELECT * FROM t WHERE id = ${id}`)', 'cur.execute(f"select * from t where id={id}")', '"SELECT * FROM t WHERE n=" + nom',
    "cors({ origin: '*' })", 'const token = Math.random()', 'rejectUnauthorized: false', 'app.run(debug=True)',
    'await bcrypt.hash("Bonjour1!", 12)'];
  ecrire(d, 'a.js', mauvais.join('\n'));
  ecrire(d, 'b.js', ['allow read: if request.auth != null;', 'using (auth.uid() = id)', 'el.textContent = nom', 'model.eval()', 'retrieval(texte)',
    "db.query('SELECT * FROM t WHERE id = ?', [id])", 'const x = Math.random()', 'bcrypt.hash(saisie, 12)', 'if (el.innerHTML === "") {}', '`Select a file ${nom}`'].join('\n'));
  ecrire(d, 'c.test.js', ['vi.mock("@/lib/prisma", () => ({}))', 'vi.mock("./meteo")', 'el.innerHTML = nom'].join('\n'));
  assert.match(controle(d, 'node', '--version').stderr, /pas vraiment testés.*c\.test\.js/, 'fausse base et aucune requête : refusé');
  ecrire(d, 'd.test.js', "await fetch(base + '/clients')");
  const r = controle(d, 'node', '--version');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /c\.test\.js:1 : test sur une fausse/);
  assert.doesNotMatch(r.stdout, /c\.test\.js:[23]/);
  for (let i = 1; i <= mauvais.length; i++) assert.match(r.stdout, new RegExp(`À RELIRE : a\\.js:${i} :`), mauvais[i - 1]);
  assert.doesNotMatch(r.stdout, /b\.js/);
});

test('application qui ne se construit plus, ou jamais interrogée', () => {
  const d = projet();
  assert.match(controle(d, 'node', '--version').stdout, /RÉSERVE : aucun test n'envoie/);
  ecrire(d, 'package.json', JSON.stringify({ name: 'x', scripts: { build: 'node -e "process.exit(1)"' } }));
  assert.match(controle(d, 'node', '--version').stderr, /ne se construit pas/);
  ecrire(d, 'package.json', JSON.stringify({ name: 'x', scripts: { build: 'node --version' } }));
  ecrire(d, 'a.test.js', "await fetch(base)");
  const r = controle(d, 'node', '--version');
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /aucun test n'envoie/);
});

test('après un déplacement incertain, tous les dossiers possibles sont contrôlés', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dacim-'));
  fs.mkdirSync(path.join(base, 'web'));
  fs.renameSync(projet(), path.join(base, 'api'));
  for (const c of ['cd web && cd - && cd api && git push', 'cd web && cd - && git -C api push', 'cd web && cd - && cd api && bash -c "git push"', 'cd api && cd ../web && cd - && git push'])
    assert.equal(decision(base, c), 'deny', c);
  assert.equal(decision(base, 'cd api && cd ../web && git push'), null, 'déplacement certain : seul le bon dossier compte');
});

test('un effacement sans retour demande un accord, le reste passe', () => {
  const d = projet();
  for (const c of ['npx prisma migrate reset --force', 'prisma db push --accept-data-loss', 'supabase db reset', 'git reset --hard HEAD~3', 'git clean -fdx',
    'psql "$URL" -c "DROP TABLE clients"', 'psql -c "delete from devis"', 'echo "TRUNCATE clients" | psql', 'railway volume delete abc', 'heroku pg:reset DATABASE', 'aws s3 rm s3://factures --recursive',
    'curl -X DELETE https://api.exemple.fr/volumes/1', 'curl -s -XDELETE https://api.exemple.fr/v/1', 'docker compose down -v', 'docker volume rm base', 'npm run db:reset', 'rm -rf donnees', 'rm -r node_modules sauvegardes', 'rm -rf .',
    'Remove-Item -Recurse -Force .\\donnees', 'Remove-Item -Force "C:\\Mes documents\\appli\\data.db"', 'rm data.db', 'rm -f prisma/dev.db*', 'del sauvegarde.sql', 'rm .env', 'rm a.txt base.sqlite', 'bash -c "rm -rf uploads"', 'cd . && rm -rf uploads'])
    assert.equal(decision(d, c), 'ask', c);
  for (const c of ['rm -rf node_modules .next', 'rm -rf ./dist/', 'Remove-Item -Recurse -Force node_modules', 'rm notes.txt', 'rm .env.example', 'rm src/db.js', 'git reset HEAD a.js', 'git commit -m "drop table et reset --hard"',
    'psql -c "DELETE FROM devis WHERE id = 3"', 'psql -c "select 1"', 'docker compose down', 'npm run dev', 'npm test', 'npm install --force', 'prisma migrate dev', 'curl https://exemple.fr/delete', 'grep -rf motifs.txt src', 'gh pr edit 3 --remove-label x'])
    assert.equal(decision(d, c), null, c);
  assert.equal(decision(projet(null), 'rm -rf donnees'), null, 'projet non cadré : jamais gêné');
  assert.equal(decision(d, 'git push --force'), 'deny', 'un accord ne masque pas un refus');
});

test('le guide se rappelle tout seul dans un projet cadré, et se propose ailleurs', () => {
  const rappel = (cwd) => spawnSync('node', [path.join(S, 'rappel.js')], { input: JSON.stringify({ cwd }), encoding: 'utf8' });
  const d = projet();
  fs.mkdirSync(path.join(d, 'src'));
  assert.match(rappel(d).stdout, /contremaitre:appli/);
  assert.match(rappel(path.join(d, 'src')).stdout, /contremaitre:appli/);
  assert.match(rappel(d).stdout, /Dernier contrôle : jamais passé/);
  assert.equal(controle(d, 'node', '--version').status, 0);
  assert.match(rappel(d).stdout, /Dernier contrôle : passé le \d{4}-\d\d-\d\d sur ce code/);
  ecrire(d, 'a.js', '1');
  assert.match(rappel(d).stdout, /Dernier contrôle : PÉRIMÉ/);
  const r = rappel(projet(null));
  assert.match(r.stdout, /contremaitre:appli/);
  assert.doesNotMatch(r.stdout, /Dernier contrôle/);
});

test('un script qui vide la base demande un accord, un script ordinaire passe', () => {
  const d = projet();
  fs.mkdirSync(path.join(d, 'mes scripts'));
  ecrire(d, 'mes scripts/seed.js', "db.exec('DELETE FROM passages; DELETE FROM clients');");
  ecrire(d, 'vide.py', 'os.remove("data.db")');
  ecrire(d, 'serveur.js', "db.prepare('DELETE FROM devis WHERE id = ?').run(id);");
  ecrire(d, 'a.test.js', "fs.rmSync(tmp)");
  for (const c of ['node "mes scripts/seed.js"', `node "${path.join(d, 'mes scripts', 'seed.js')}"`, 'cd "mes scripts" && node seed.js', 'python vide.py', `node -e "db.exec('DROP TABLE clients')"`])
    assert.equal(decision(d, c), 'ask', c);
  for (const c of ['node serveur.js', 'node a.test.js', 'node --test', 'node absent.js', `node "${path.join(S, 'controle.js')}" -- npm test`, 'node -e "console.log(1)"'])
    assert.equal(decision(d, c), null, c);
});

test('le contrôle réclame la relecture par un œil neuf, sauf au niveau 1', () => {
  for (const [n, attendu] of [[1, false], [2, true], [3, true]]) {
    const r = controle(projet(n), 'node', '-e', '0');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.includes('Œil neuf'), attendu, `niveau ${n}`);
  }
});

test('un effacement est vu depuis le dossier du dessus, et un nom de dossier refabriqué ne suffit pas hors du projet', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dacim-'));
  const d = path.join(base, 'appli');
  fs.renameSync(projet(), d);
  ecrire(d, 'seed.js', "db.exec('DELETE FROM clients')");
  for (const c of ['rm -rf appli', 'rm -rf ./appli/donnees', `rm -rf "${d}"`, 'rm appli/data.db', 'node appli/seed.js', 'Remove-Item -Recurse -Force appli'])
    assert.equal(decision(base, c), 'ask', c);
  for (const c of ['rm -rf appli/node_modules', 'rm -rf autre', 'rm autre.db'])
    assert.equal(decision(base, c), null, c);
  assert.equal(decision(d, 'rm -rf ../sauvegardes/build'), 'ask');
  assert.equal(decision(d, 'rm -rf node_modules, dist'), null);
});

test('un script écrit puis lancé dans la même commande demande un accord', () => {
  const d = projet();
  assert.equal(decision(d, "cat > vide.js <<'FIN'\ndb.exec('DELETE FROM clients');\nFIN\nnode vide.js"), 'ask');
  assert.equal(decision(d, "cat > lit.js <<'FIN'\ndb.exec('SELECT 1');\nFIN\nnode lit.js"), null);
});

test('un envoi qui écrase ou supprime demande un accord, même après un contrôle réussi', () => {
  const d = projet();
  assert.equal(controle(d, 'node', '--version').status, 0);
  for (const c of ['git push --force', 'git push -f', 'git push -uf origin main', 'git push --force-with-lease', 'git push origin +main', 'git push origin :main', 'git push -d origin main', 'git push origin --delete main', 'git push --mirror', 'git push --prune origin'])
    assert.equal(decision(d, c), 'ask', c);
  for (const c of ['git push', 'git push -u origin main', 'git push --follow-tags', 'git push origin main:main', 'git push origin feat-d'])
    assert.equal(decision(d, c), null, c);
});

test('le contrôle rappelle les questions restées ouvertes dans le cadrage', () => {
  const d = projet(1);
  const lignes = () => (controle(d, 'node', '-e', '0').stdout.match(/^À DEMANDER : .*$/gm) ?? []).map((l) => l.slice(13));
  assert.equal(lignes().length, 1, 'hébergement jamais choisi');
  assert.match(lignes()[0], /Où l'application tournera/);
  ecrire(d, 'securite/cadrage.md', `niveau: 1
hébergement: local, hébergeur à choisir plus tard
| Notes | suivi | à préciser (proposition : 1 an) |
| Nom | contact | 3 ans |
## Les lots
- [x] Lot 1, à préciser autrefois
- [ ] Lot 2, le planning
## À préciser
- Hébergeur : supposé en France
  suite de la phrase
- <question sans réponse>
- rien d'autre
## Journal
- tout va bien
`);
  assert.deepEqual(lignes(), ['hébergement: local, hébergeur à choisir plus tard', 'Notes | suivi | à préciser (proposition : 1 an)', 'Hébergeur : supposé en France']);
});
