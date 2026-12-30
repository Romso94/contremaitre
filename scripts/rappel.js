// Hook SessionStart : rappelle à Claude de suivre le guide sans que l'utilisateur ait à taper la commande.
const fs = require('node:fs');
const { trouverRacine, empreinte, fichierControle } = require('./commun.js');

let cwd = process.cwd();
try { cwd = JSON.parse(fs.readFileSync(0, 'utf8')).cwd ?? cwd; } catch { /* dossier courant */ }
const racine = trouverRacine(cwd);
if (racine) {
  console.log('Ce projet est suivi par Contremaître (securite/cadrage.md). Avant de lire, modifier, installer ou effacer quoi que ce soit, charge le skill contremaitre:appli et suis-le, même si la demande paraît simple ou pressée. L\'utilisateur n\'est pas développeur : il compte sur ces étapes et ne pensera pas à les demander.');
  // Le cadrage dit « contrôle passé » pour toujours : l'état réel est donné ici, sinon il est recopié comme un fait.
  let etat = 'jamais passé sur ce poste';
  try {
    const note = JSON.parse(fs.readFileSync(fichierControle(racine), 'utf8'));
    etat = note.empreinte === empreinte(racine) ? `passé le ${note.date.slice(0, 10)} sur ce code` : 'PÉRIMÉ, le code a changé depuis';
  } catch { /* jamais contrôlé */ }
  console.log(`Dernier contrôle : ${etat}. « Contrôle passé » ou « tests passés » écrit dans le cadrage raconte le passé : avant de l'annoncer, ou si on te demande un bilan, lance controle.js dans cette conversation et donne le résultat que tu as vu. Si on te signale un défaut : écris d'abord le test qui échoue, corrige la cause, cherche la même erreur dans les autres fichiers, et dis où tu as cherché.`);
} else {
  console.log('Contremaître est installé. Si l\'utilisateur veut créer, reprendre, modifier ou mettre en ligne une application, un site avec des comptes, une page de rendez-vous ou de commande, un formulaire, un tableau de bord ou un outil pour son activité, même « vite fait », charge le skill contremaitre:appli avant toute question et tout code, sans attendre qu\'il tape la commande, et dis-le en une phrase. Pour toute autre demande (question, texte, tableur, script jetable), ou s\'il préfère s\'en passer, n\'en parle pas.');
}
