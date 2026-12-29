# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

There is no build, lint, or test tooling in this repository: no package.json, no bundler, no test runner, and no README. To view the site, open `index.html` directly in a browser. No server is required.

## Architecture

This is a static, single-page site written in plain HTML, CSS, and vanilla JavaScript.

- **Routing (`js/app.js`):** Navigation uses the URL hash. `route()` shows the `.page` section whose `id` matches `location.hash`, and falls back to `#bulunamadi` (the "not found" page) for unknown hashes. It also sets `document.title` from the `titles` map and marks the matching nav link as `.active`. Adding a page means adding a `<section class="page">` in `index.html`, a `nav a[data-route]` link, and an entry in `titles`.
- **Carousel (`js/app.js`, `#carousel` in `index.html`):** Slides are `<figure class="slide">` elements inside `.carousel-track`, moved with `translateX`. The dot buttons are generated from the slide count at startup, so adding or removing slides needs no JS change. Arrow-key navigation is active only while the gallery is visible, which is checked with `carousel.offsetParent`.
- **Theme (`js/app.js`, `css/style.css`):** The theme is stored as `data-theme` on `<html>` and persisted in `localStorage` under the key `theme`. The default is dark. All colors are CSS custom properties defined under `:root, [data-theme="dark"]` and `[data-theme="light"]`. New colored UI should use these variables so both themes keep working.
- **Images:** Gallery tiles are CSS gradients set inline in `index.html`. The home page image is `images/car.svg`, styled by the `.car-img` class.

## Notes

- Visible text is in `index.html` and partly in `js/app.js` (button labels and carousel dot labels). The `<html lang="tr">` attribute does not match some of the Azerbaijani text (for example, "Haqqında" and "Önceki"/"Sonraki"). Check the language before changing copy.
