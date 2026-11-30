# tersa.tech

Source for [tersa.tech](https://tersa.tech), the website for Tersa's open-source tools. GitHub Pages serves it as plain HTML, CSS and JavaScript. The one build step copies the files and fills in two numbers.

`.github/workflows/pages.yml` publishes the site on every push to `main` and once a day. Each run calls `.github/scripts/build.mjs`, which copies the site into `_site/` and fetches two things: the BraveDebloater star count from the GitHub API, and its OpenSSF Scorecard score and scoring date from api.scorecard.dev.

`index.html` holds neither number. The `data-stars`, `data-scorecard` and `data-scorecard-date` elements sit empty and hidden in the source, and the build fills them in and shows them. If an API call fails, the build reuses the value tersa.tech already shows. If it can't read that either, the fact stays hidden. A visitor's browser calls neither API.

GitHub pauses scheduled workflows after 60 days without a commit, so push something or re-enable the workflow under Actions if the numbers stop moving.

## Preview

You need Node 18 or newer.

```
node .github/scripts/build.mjs
python -m http.server 8000 --directory _site
```

Then open http://localhost:8000. You can serve the repository root instead, but the star count and score stay hidden there.

## License

This repository is not open source. © 2026 Vince. All rights reserved. That covers the site's text, design, code and the Tersa name and mark. GitHub's terms let you view and fork it on GitHub, but you need permission to reuse any of it elsewhere.

Exceptions:

- The Geist and Geist Mono fonts in `assets/fonts/` belong to The Geist Project Authors and ship under the SIL Open Font License 1.1. See `assets/fonts/OFL.txt`.
- The platform logos in `assets/icons/` belong to their owners. The Windows and PowerShell files come from the BraveDebloater repository. The Apple and Linux files come from [Simple Icons](https://simpleicons.org), which publishes its files under CC0 1.0.
- `assets/icons/openssf.svg` is the OpenSSF icon, unmodified, from the [OpenSSF artwork repository](https://github.com/ossf/artwork) under the Apache License 2.0. See `assets/icons/openssf-LICENSE.txt`. The Linux Foundation owns the OpenSSF trademarks.
- `assets/icons/star.svg` comes from [Phosphor Icons](https://phosphoricons.com) under the MIT License. The file carries its copyright notice.
- Each tool has its own license in its own repository. [BraveDebloater](https://github.com/osfv/BraveDebloater) uses the MIT License, which covers that tool only and not this site.
