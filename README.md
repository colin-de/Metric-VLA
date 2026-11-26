# Metric-VLA project page

Static project page for *Metric-VLA: Closing the Loop Between 3D Object Pose and Action* (branch `web`).

- `index.html`, `static/css/style.css`: the page; no build step and no external dependencies.
- `static/pdf/Metric-VLA.pdf`: local build of the paper (tectonic, TeX Gyre Termes).
- `static/images/`: figures rendered from the paper sources; `logos/` holds the affiliation logos (TUM, Meta, Siemens from Wikimedia Commons; MCML from mcml.ai).
- `static/videos/`: short muted clips cut from the supplementary video (motivation, residual walkthrough, simulation pipeline, four rollouts).

Preview locally with `python3 -m http.server` and open <http://localhost:8000>.
To serve it with GitHub Pages: Settings → Pages → Deploy from a branch → `web` / root.

Open items: the arXiv link in the header (`TODO` in `index.html`) and the BibTeX entry once the paper is listed.
