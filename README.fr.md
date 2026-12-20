<p align="right"><a href="README.md">English</a> | <b>Français</b></p>

<h1 align="center">Jellyfin Streaming</h1>
<p align="center"><b>Un thème sombre et violet, façon plateforme de streaming, pour <a href="https://jellyfin.org">Jellyfin</a> 12.x &mdash; sur PC et mobile.</b></p>

<p align="center">
  <img alt="Licence : MIT" src="https://img.shields.io/badge/licence-MIT-7c3aed?style=flat-square">
  <img alt="Jellyfin 12.x" src="https://img.shields.io/badge/Jellyfin-12.x-a78bfa?style=flat-square">
  <img alt="PC et mobile" src="https://img.shields.io/badge/PC%20%2B%20mobile-oui-1a1626?style=flat-square">
  <img alt="CSS + JS" src="https://img.shields.io/badge/CSS%20%2B%20JS-Injector-c4b5fd?style=flat-square">
</p>

<p align="center"><img src="screenshots/hero.jpg" alt="Jellyfin Streaming" width="100%"></p>

## Fonctionnalités

**Avec le CSS seul**
- Palette très sombre (`#0d0b14`) et accent violet, titres en Space Grotesk, texte en Inter.
- Barre du haut transparente qui devient du verre dépoli au défilement, logo lumineux.
- Affiches arrondies avec contour violet au survol, boutons en pilule, menus, fenêtres et tableau de bord restylés.
- Lecteur vidéo restylé et bouton **Passer l'intro / le générique** (avec le plugin Intro Skipper).
- Écran de chargement et page de connexion dans le même style.

**Avec les deux scripts (JavaScript Injector)**
- **Bannière « À la une »** plein écran sur l'accueil, avec un extrait vidéo muet en fond.
- **Rangées façon Netflix** : suggestions, mieux notés, genres, sagas, par décennie, séries, et un **Top 10** avec grands chiffres.
- **Aperçu au survol** des affiches : infos, boutons et court extrait vidéo.
- **Fiche film** : grande image, logo et extrait muet de 40 s en fond.
- **Fiche série** : saisons en pastilles (avec flèches) et liste d'épisodes claire.
- **Page acteur** : fond flouté, photo ronde et filmographie en rangée.
- Bibliothèques avec onglets de vues, pastilles de genres et vue Genres en tuiles.
- Mobile : logo compact et navigation dans le menu de l'avatar (plus de menu hamburger).

## Captures

| Accueil | Aperçu au survol |
| :---: | :---: |
| <img src="screenshots/home.jpg"> | <img src="screenshots/hover-preview.jpg"> |
| **Série** | **Acteur** |
| <img src="screenshots/series-episodes.jpg"> | <img src="screenshots/actor.jpg"> |
| **Lecteur** | **Passer l'intro** |
| <img src="screenshots/player.jpg"> | <img src="screenshots/skip-intro.jpg"> |

<p align="center"><img src="screenshots/mobile-menu.png" alt="Menu mobile" width="280"></p>

## Installation

### 1. Le CSS (environ 1 minute)

Dans Jellyfin, ouvre **Tableau de bord &rarr; Général &rarr; CSS personnalisé** (Image de marque), colle cette ligne et enregistre :

~~~css
@import url("https://cdn.jsdelivr.net/gh/XatgXV/jellyfin-theme@main/theme.css");
~~~

Recharge la page (Ctrl+F5). Tout le style est déjà là.

> **Astuce : figer une version.** `@main` suit les dernières modifications (jsDelivr peut garder un cache de quelques heures). Mets un tag comme `@v1.0.0` pour un rendu qui ne change plus.

### 2. Les scripts (facultatif : bannières, rangées, aperçus)

1. Installe le plugin **JavaScript Injector** : **Tableau de bord &rarr; Plugins &rarr; Dépôts**, ajoute `https://raw.githubusercontent.com/n00bcodr/jellyfin-plugins/main/12/manifest.json`, installe *JavaScript Injector* depuis le catalogue puis redémarre Jellyfin.
2. Dans les réglages du plugin, ajoute **deux scripts** (activés, « nécessite une authentification » coché) :

**Streaming**
~~~js
(async () => {
  // Charge la dernière version publiée, vérifiée au plus une fois par heure
  let c = {}; try { c = JSON.parse(localStorage.stThemeSha || '{}'); } catch (e) {}
  if (!c.sha || Date.now() - c.t > 3600e3) {
    try { const r = await fetch('https://api.github.com/repos/XatgXV/jellyfin-theme/commits/main', { headers: { Accept: 'application/vnd.github.sha' } });
      if (r.ok) { c = { sha: (await r.text()).trim(), t: Date.now() }; localStorage.stThemeSha = JSON.stringify(c); } } catch (e) {}
  }
  const s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/gh/XatgXV/jellyfin-theme@' + (c.sha || 'main') + '/scripts/streaming.js';
  document.head.appendChild(s);
})();
~~~

**Streaming extras**
~~~js
(async () => {
  // Charge la dernière version publiée, vérifiée au plus une fois par heure
  let c = {}; try { c = JSON.parse(localStorage.stThemeSha || '{}'); } catch (e) {}
  if (!c.sha || Date.now() - c.t > 3600e3) {
    try { const r = await fetch('https://api.github.com/repos/XatgXV/jellyfin-theme/commits/main', { headers: { Accept: 'application/vnd.github.sha' } });
      if (r.ok) { c = { sha: (await r.text()).trim(), t: Date.now() }; localStorage.stThemeSha = JSON.stringify(c); } } catch (e) {}
  }
  const s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/gh/XatgXV/jellyfin-theme@' + (c.sha || 'main') + '/scripts/streaming-extras.js';
  document.head.appendChild(s);
})();
~~~


> Le chargeur demande à GitHub la dernière version au plus une fois par heure et charge exactement celle-là depuis le CDN : les mises à jour arrivent en moins d'une heure, sans vider de cache.

3. Enregistre et recharge la page.

Sans CDN : colle plutôt le **contenu complet** de <a href="scripts/streaming.js">streaming.js</a> et <a href="scripts/streaming-extras.js">streaming-extras.js</a>, et tout <a href="theme.css">theme.css</a> dans le CSS personnalisé.

### 3. Passer l'intro / le générique (facultatif)

Installe le plugin [Intro Skipper](https://github.com/intro-skipper/intro-skipper) et laisse-le analyser tes séries. Jellyfin affiche alors un bouton *Passer* pendant les génériques, déjà stylé par le thème.

### Réglages

- Les extraits vidéo en fond se coupent par navigateur : `localStorage.stPreview = 'off'` dans la console.
- Les scripts ne font que **lire** la bibliothèque, ils ne modifient rien sur le serveur.

## Compatibilité

- Interface web de Jellyfin **12.x** (testé sur 12.4.0), navigateurs PC et mobiles.
- Les applis mobiles officielles qui affichent l'interface web reçoivent le CSS ; leurs barres natives (par exemple la barre du bas de l'appli iOS) ne peuvent pas être changées par un thème.
- Les noms de classes peuvent changer d'une version de Jellyfin à l'autre : si quelque chose cloche après une mise à jour, ouvre une issue avec une capture.

## Dépannage

- **Rien ne change** : recharge deux fois de suite (Jellyfin garde le CSS personnalisé en cache) et vérifie que la ligne est bien enregistrée.
- **Les scripts ne tournent pas** : vérifie que JavaScript Injector est actif et que les deux scripts sont activés, puis recharge.
- **Ancien rendu après une mise à jour** : `@main` est en cache ; fige un tag ou attends que le cache du CDN se rafraîchisse.

## Avertissement

Thème communautaire non officiel, sans lien avec le projet Jellyfin.

## Crédits

Conçu par [XatgXV](https://github.com/XatgXV), **avec [Claude](https://claude.ai) d'Anthropic** comme co-designer et binôme de code.

## Licence

[MIT](LICENSE)
