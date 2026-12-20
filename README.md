<p align="right"><b>English</b> | <a href="README.fr.md">Français</a></p>

<h1 align="center">Jellyfin Streaming</h1>
<p align="center"><b>A dark violet, streaming-service style theme for <a href="https://jellyfin.org">Jellyfin</a> 12.x &mdash; on PC and mobile.</b></p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-7c3aed?style=flat-square">
  <img alt="Jellyfin 12.x" src="https://img.shields.io/badge/Jellyfin-12.x-a78bfa?style=flat-square">
  <img alt="PC and mobile" src="https://img.shields.io/badge/PC%20%2B%20mobile-yes-1a1626?style=flat-square">
  <img alt="CSS + JS" src="https://img.shields.io/badge/CSS%20%2B%20JS-Injector-c4b5fd?style=flat-square">
</p>

<p align="center"><img src="screenshots/hero.jpg" alt="Jellyfin Streaming" width="100%"></p>

## Features

**With the CSS alone**
- Deep dark palette (`#0d0b14`) with a violet accent, Space Grotesk titles and Inter text.
- Transparent top bar that turns into frosted glass when you scroll, with a glowing logo.
- Rounded posters with a violet ring on hover, pill buttons, restyled menus, dialogs and dashboard.
- Restyled video player and a **Skip intro / Skip credits** button (works with the Intro Skipper plugin).
- Loading screen and login page in the same style.

**With the two scripts (JavaScript Injector)**
- Full-screen **"featured" banner** on the home page, with a muted background clip.
- Netflix-like **home rows**: suggestions, top rated, genres, sagas, by decade, series, plus a **Top 10** with big numbers.
- **Hover preview** on posters: info, buttons and a short video clip.
- **Movie page**: large backdrop, logo and a 40-second muted clip in the background.
- **Series page**: seasons as chips (with arrows) and a clean episode list.
- **Actor page**: blurred backdrop, round photo and filmography row.
- Libraries with view tabs, genre chips and a genre tile view.
- Mobile: compact logo, and navigation moved into the avatar menu (no hamburger).

> The labels added by the scripts ("À la une", "Les mieux notés", ...) are in French for now.

## Screenshots

| Home | Hover preview |
| :---: | :---: |
| <img src="screenshots/home.jpg"> | <img src="screenshots/hover-preview.jpg"> |
| **Series** | **Actor** |
| <img src="screenshots/series-episodes.jpg"> | <img src="screenshots/actor.jpg"> |
| **Player** | **Skip intro** |
| <img src="screenshots/player.jpg"> | <img src="screenshots/skip-intro.jpg"> |

<p align="center"><img src="screenshots/mobile-menu.png" alt="Mobile menu" width="280"></p>

## Installation

### 1. The CSS (about 1 minute)

In Jellyfin, open **Dashboard &rarr; General &rarr; Custom CSS** (Branding), paste this single line and save:

~~~css
@import url("https://cdn.jsdelivr.net/gh/XatgXV/jellyfin-theme@main/theme.css");
~~~

Reload the page (Ctrl+F5). That's already the whole look.

> **Tip &ndash; pin a version.** `@main` follows the latest changes (jsDelivr may cache it for a few hours). Pin a tag such as `@v1.0.0` for a look that never changes.

### 2. The scripts (optional, for banners, rows and previews)

1. Install the **JavaScript Injector** plugin: **Dashboard &rarr; Plugins &rarr; Repositories**, add `https://raw.githubusercontent.com/n00bcodr/jellyfin-plugins/main/12/manifest.json`, then install *JavaScript Injector* from the catalog and restart Jellyfin.
2. In the plugin settings, add **two scripts** (enabled, "requires authentication" ticked):

**Streaming**
~~~js
(async () => {
  // Loads the latest published version (newest commit), checked at most once an hour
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
  // Loads the latest published version (newest commit), checked at most once an hour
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


> The loader asks GitHub for the newest version at most once an hour and loads exactly that version from the CDN, so updates arrive within an hour without clearing any cache.

3. Save and reload the page.

Prefer no CDN? Paste the **full content** of <a href="scripts/streaming.js">streaming.js</a> and <a href="scripts/streaming-extras.js">streaming-extras.js</a> instead, and the full <a href="theme.css">theme.css</a> in Custom CSS.

### 3. Skip intro / credits (optional)

Install the [Intro Skipper](https://github.com/intro-skipper/intro-skipper) plugin and let it analyse your series. Jellyfin then shows a *Skip* button during openings and end credits, already styled by the theme.

### Settings

- Background clips can be turned off per browser: run `localStorage.stPreview = 'off'` in the browser console.
- The scripts only **read** your library. They never change anything on the server.

## Compatibility

- Jellyfin **12.x** web client (tested on 12.4.0), desktop browsers and mobile browsers.
- The official mobile apps that show the web interface get the CSS; native app bars (for example the bottom bar of the iOS app) cannot be changed by a theme.
- Class names can change between Jellyfin releases: if something looks off after an update, please open an issue with a screenshot.

## Troubleshooting

- **Nothing changed**: hard-refresh twice (Jellyfin caches the custom CSS) and check that the line is saved.
- **Scripts not running**: check that JavaScript Injector is active and that both scripts are enabled, then reload.
- **Old look after an update**: you are on a cached `@main`; pin a tag or wait for the CDN cache to refresh.

## Disclaimer

This is an unofficial community theme, not affiliated with the Jellyfin project.

## Credits

Designed by [XatgXV](https://github.com/XatgXV), **featuring [Claude](https://claude.ai) by Anthropic** as the co-designer and pair-programmer.

## License

[MIT](LICENSE)
