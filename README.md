# Jeniffer Arvayo · Author Website

A mock personal website for **Jeniffer Arvayo**, an indie author writing romance, magic, and mystery.
Her stories are set in Vince, Wisconsin: *Framed by Fate* (1994) and the mini novella *Serene* (1934).

The site is plain HTML, CSS, and JavaScript. There's no build step and nothing to install.

---

## Preview it on your computer

```bash
python3 dev.py
```

Then open **http://localhost:5173**. Save any file and the page refreshes by itself.

While previewing on localhost, a small **✦ Design** button sits in the bottom-left corner. It lets you try the headline font, accent color, sky strength, sparkles, paper grain, photo tint, and motion. Only you see it. It never shows on the live site. Add `?design` to the live URL if you ever need it there.

Handy preview links:

| Link | What it does |
| --- | --- |
| `http://localhost:5173/?intro` | Replays the first-visit intro |
| `http://localhost:5173/?nointro` | Skips the intro |
| `http://localhost:5173/?lite` | Previews lite mode (what slower phones get) |

---

## What's on the page

1. **Intro.** On the first visit, a sparkle ignites and her name writes itself in ink, then the screen dissolves into the sky. It plays once per browser session and can be skipped with a click or key press.
2. **The sky.** One magical sky sits behind the whole page and changes as you scroll: lavender dawn, golden hour, rose, dusk, twilight, then night. Clouds drift, stars twinkle, soft light motes float, and the crescent moon travels across.
3. **The dive.** Scrolling past "Welcome to Vince" works like a camera flying forward. Her tagline (*A spell. A bloodline. A forgotten past.*) passes by, and you fly through a cloud into the story.
4. **On the shelf.** Her four books are 3D books floating over a carved shelf. Hover one and it slides out toward you, tilts with your cursor, and a silk ribbon bookmark unfolds with its status while the other books soften out of focus. Click a book for details. On phones, the shelf swipes.
5. **About.** Her portrait opens like an arched window, next to her bio and a handwritten signature.
6. **The world.** A time-travel scene counts from 1934 to 1994 over a turning moon, followed by the little details of Vince as a book-style table of contents.
7. **Letters from Vince.** The newsletter letter unfolds as you scroll to it. Every **Subscribe** button opens the same letter as a popup over a soft, textured veil.

**Living details:** handwritten lines gently wobble, hand-drawn line art "boils" like 2D animation, titles catch a pearl foil shimmer, and the paper has a soft film grain.

**Built for every device:**
- Everything respects **Reduce Motion**: the look stays, but the big movements stop.
- Slower devices (or visitors with data saver on) automatically get a **lite mode** with fewer, cheaper effects. Add `?lite` to the URL to preview it.

---

## Files

```
index.html              The whole page (content + structure)
assets/css/styles.css   Base design: colors, type, buttons, sections
assets/css/*.css        One file per feature: sky, camera, shelf, letter, magic, intro
assets/js/main.js       Core: menu, book details, newsletter form, shared helpers (window.JA)
assets/js/sky.js        The page-wide sky
assets/js/camera.js     Smooth scrolling (Lenis) + the scroll "camera" scenes
assets/js/shelf.js      The 3D bookshelf
assets/js/letter.js     The unfolding newsletter letter
assets/js/magic.js      Reveal animations, wobbling text, cursor and hover effects
assets/js/intro.js      The first-visit intro
assets/js/controls.js   The ✦ Design panel (localhost only)
assets/img/             Portrait (WebP + JPEG), favicon, app icons
assets/share/           Link-preview image + looping video (iMessage, Discord, WhatsApp...)
tools/share-card/       How the share card was made (see its README to regenerate)
dev.py                  Local preview server with live reload
.github/workflows/      Publishes the site to GitHub Pages
```

---

## Editing content

| To change… | Edit |
| --- | --- |
| Bio, headings, links | `index.html` |
| A book's card on the shelf | `index.html`, between the `SHELF` markers |
| A book's details popup (text, facts, buttons) | `JA.BOOKS` in `assets/js/main.js` |
| "Latest letters" list | `index.html`, in the `#letters` section |
| Colors and fonts | the `:root` block at the top of `assets/css/styles.css` |
| Her photo | replace the files in `assets/img/` (keep the same names, 4:5 portrait) |

Still to come from Jeniffer: one-line descriptions for **Vince** and **City of the Moon**, plus real cover art. The current covers are designed placeholders.

---

## Newsletter (beehiiv)

Right now, **Subscribe** checks the email address and then opens her beehiiv sign-up page in a new tab. beehiiv doesn't let a website send it an email directly without a secret key, and secret keys can't live on a public site.

To make sign-ups happen right on the page:

1. In beehiiv, go to **Subscribers → Subscribe forms → Create new form**.
2. Style it (the "Slim" layout fits best), then click **Get embed code**.
3. Paste the embed code into the `#letters` section of `index.html`, replacing the `<form class="subscribe">` block.

Another option is a tiny serverless function (for example, a Cloudflare Worker) that holds the API key and keeps the custom-designed form. That takes a little more setup.

---

## Link previews

When the link is shared, apps show `assets/share/card.jpg` (1200x630). iMessage also plays `assets/share/card.mp4`, a 5-second seamless loop.

The tags live at the top of `index.html` and use the full site address. If the site moves to a custom domain, find and replace `https://imjustinliao.github.io/Jennifer-Website/` there. Apps cache previews, so bump the `?v=1` at the end of the image and video links after changing them.

---

## Publishing on GitHub Pages

The workflow in `.github/workflows/pages.yml` publishes the site every time `main` is pushed.

It's live at **https://imjustinliao.github.io/Jennifer-Website/**. Pages is set to deploy from GitHub Actions, and each push to `main` goes live in about a minute.

---

## Design notes

- **Color:** blush paper and a lavender-pink sky, taken from her Instagram highlight covers. Rosewood (`#9A4652`) is the single accent.
- **Type:** Caveat (handwritten headlines), Lora (reading text), Special Elite (small typewriter labels). These come from her Vince mood board.
- **Layout:** couture-house calm, inspired by fashion sites: centered, airy, hairline rules, small tracked capitals.
- **Motion:** slow, soft, and interruptible. Everything animates position and opacity only, so it stays smooth on phones.
- **Photos:** the mood board's photos belong to other people (WorldAtlas and others), so they are used only as inspiration, never on the site.
