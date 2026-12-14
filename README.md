# HERE Measure
HERE Maps with measurment tools

## GitHub Pages

This is a static site with no build step. Publish the existing repository from
**Settings > Pages > Build and deployment > Deploy from a branch**, selecting
**main** and **/ (root)**, then **Save**.

Expected project URL: https://matijas26.github.io/HERE-Measure/

`index.html`, `css/`, `js/`, and `config.js` are served directly from the repository
root. Local asset references are relative so they work under `/HERE-Measure/`.
`.nojekyll` disables Jekyll processing. No Actions workflow or backend is required.

`config.js` is intentionally tracked so the deployed site receives its HERE
configuration. Its browser-side API key is visible to clients. Restrict the key
using HERE Trusted Domains for `https://matijas26.github.io` and any required
local development origins. The key value is not reproduced in this document.

## Image overlay

Open **Slika preko mape**, then upload a JPG, PNG or WebP (up to 30 MB).
The image is initially centered on the current view. Use **Postavi centar klikom
na mapu** to move its center, then adjust ground width, rotation and the 1/5/20 m
nudge buttons. Use landmarks on the ground to align it. Opacity ranges from 0%
(invisible) to 100% (opaque); the order selector places the image behind or in
front of measurement objects, always above the satellite basemap.

**Sačuvaj** stores one image and its placement in IndexedDB in the current browser.
**Učitaj sačuvano** restores it, including after reloading. Data is not uploaded
to a server. Removing the visible image does not erase the saved copy; saving
another image replaces that copy. Browser data clearing removes saved images.

This is manual similarity alignment (translation, uniform scale and rotation),
not orthorectification or survey-grade georeferencing. Perspective differences
may prevent every landmark from matching. Rendered image textures are limited
to 4096 pixels per side to bound GPU memory usage.
