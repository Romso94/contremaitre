// Hook SessionStart : dans un projet cadré, rappelle à Claude de suivre le guide sans que l'utilisateur ait à le demander.
const fs = require('node:fs');
const { trouverRacine } = require('./commun.js');

let cwd = process.cwd();
try { cwd = JSON.parse(fs.readFileSync(0, 'utf8')).cwd ?? cwd; } catch { /* dossier courant */ }
if (trouverRacine(cwd))
  console.log('Ce projet est suivi par Contremaître (securite/cadrage.md). Avant de lire, modifier, installer ou effacer quoi que ce soit, charge le skill contremaitre:appli et suis-le, même si la demande paraît simple ou pressée. L\'utilisateur n\'est pas développeur : il compte sur ces étapes et ne pensera pas à les demander.');
