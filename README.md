# speedZine

Make a one-sheet, no-staple zine in 5 minutes: lay out 8 pages, print on Letter / A4 / A3, cut once, fold, done. Includes a public gallery and a tip-jar button.

## Structure

```
index.html        page
css/app.css       base styles
css/taste.css     visual layer (taste version)
js/               editor, renderer, fold animation, QR, site scripts
js/config.js      settings (tip-jar link) — edit before deploying
api/zines.js      gallery API (Vercel Function + Vercel Blob)
```

No build step: it's a static site plus one serverless function.

## Deploy on Vercel

1. Import this GitHub repo in Vercel (**Add New → Project**). Framework preset: **Other**. Leave build command and output directory empty.
2. In the project, go to **Storage → Create → Blob** and connect it to the project. This adds `BLOB_READ_WRITE_TOKEN` automatically.
3. Redeploy. The gallery now saves and lists published zines.

Without the Blob store the site still works; the gallery just runs in local "preview mode" (published zines only live in the visitor's tab).

## Settings

Tips go through Ko-fi (`https://ko-fi.com/watxdesign`), set in `js/config.js`. Leave `coffeeUrl` empty to hide the coffee buttons.

## Local preview

```
npx vercel dev
```
