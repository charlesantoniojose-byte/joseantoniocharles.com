# Jose Antonio Charles, Professional Portfolio

Portfolio site for Jose Antonio Charles, M.S. Chemical Engineer specializing in process safety, hazard analysis, and process simulation.

Static HTML/CSS/JS, no build step.

## Structure

- `index.html`: the whole site, one page with these sections:
  1. Hero: elevator pitch, View Projects / Download Resume buttons, LinkedIn and email, key metrics
  2. Project case studies in Challenge / Approach / Result form, with a category filter
  3. Skills matrix, each row tied to where it was applied
  4. Experience timeline
  5. About, education, and engineering philosophy
  6. Contact form and direct links
- `css/style.css`: styles (responsive, print styles included)
- `js/script.js`: mobile nav (Escape and tap-outside close it), active-section highlight, project filter with a
  screen-reader status line, interactive process flow diagram, scroll reveal, and a 3-degree depth tilt on case
  visuals. Every effect is skipped under prefers-reduced-motion and the page is complete without JavaScript.
- `js/drum-viewer.js`: 3D flash-drum viewer on the APEX case study (ADR-004). script.js imports it only when a
  visitor presses "View the flash drum in 3D". Geometry is generated in code; nothing is simulated.
- `js/lib/three-drum.min.js`: vendored, tree-shaken Three.js r188 bundle (MIT, see `three-LICENSE.txt`). Do not edit
  by hand: rebuild with `tools/vendor-three/build.sh` (needs Node) and the audit checks its hash and 700 KB budget.
  `drum-viewer.js` is not cache-busted by the publish stamp, so changes to it can take up to 10 minutes to reach visitors.
- `bookshelf/index.html`: Process Safety Bookshelf (CSS 3D rotating bookcase, self-contained). Banner images ship
  as AVIF and WebP with the JPEG as fallback; re-encode all three if the banner changes.
- `assets/docs/Jose_Antonio_Charles_Resume.pdf`: resume download, exported from the master resume in
  `OneDrive/Career/Engineer/Year/2026/General/Jose Charles Resume.docx`
- `assets/img/`: project figures (APEX closed-loop plot comes from `Personal Projects/Process Simulation Software/examples/plots/`)
- `portfolio/index.html`: redirect from the old portfolio sub-page to `#projects`

## Contact form

GitHub Pages has no backend, so the form opens the visitor's email app with the message filled in.
To receive submissions directly instead, create a free Formspree form and change the form's `action`
to the Formspree URL, then remove the submit handler at the bottom of `js/script.js`.

## Updating content

- New project: copy one `<article class="case">` block in `index.html`. Set `data-cat` to one or more of
  `safety design mfg software` so the filter picks it up.
- New resume: re-export the master resume to PDF and overwrite `assets/docs/Jose_Antonio_Charles_Resume.pdf`.
- Only publish employer work at a non-confidential level; no proprietary drawings, P&IDs, or data.

## Hosting: GitHub Pages at joseantoniocharles.com

- Repo: `github.com/charlesantoniojose-byte/joseantoniocharles.com` (public, branch `main`)
- `CNAME` tells GitHub Pages to serve the site at `joseantoniocharles.com`; `.nojekyll` skips Jekyll processing.
- DNS at the registrar:
  - `A` records for `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
  - `AAAA` records for `@`: `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`
  - `CNAME` record for `www`: `charlesantoniojose-byte.github.io`
- In the repo, Settings > Pages: source `main` / `(root)`, custom domain `joseantoniocharles.com`, then tick
  **Enforce HTTPS** once the certificate is issued.
- To publish changes: commit and `git push`. The site updates in about a minute.

## Monthly audit and publishing

Edit files in this folder; GitHub is updated automatically once a month.

- **Schedule:** the 1st of every month at 10:00 (user crontab, tagged `# portfolio-site-audit`).
- **Script:** `tools/site_audit.py --publish` audits the folder and the live site, then commits and
  pushes to GitHub if nothing blocking was found. Not published to the site (excluded in `_config.yml`).
- **Report:** `.audit/latest.md` (plus one dated file per run; `.audit/cron.log` has raw output).
  A macOS notification says whether the run passed.
- **Levels:** FAIL blocks publishing (broken HTML or links, em dashes, secrets, transcript or key
  files, files over 25 MB, wrong CNAME). ALERT means the live site or a push needs attention
  (DNS, certificate, deploy mismatch, sign-in). WARN is worth a look (resume PDF older than the
  master resume, dead external links, missing alt text).
- **Run it now:** `python3 tools/site_audit.py` (audit only) or `python3 tools/site_audit.py --publish`.
- **Pushing needs a GitHub sign-in once:** `~/.local/bin/gh auth login` then `~/.local/bin/gh auth setup-git`.
