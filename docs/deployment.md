# Publish Opay Wrapped

The deployed site serves static HTML, JavaScript, fonts, and PDF.js support files. Statements are read in the visitor's browser; publishing the app does not add a PDF upload endpoint, account database, analytics, or API keys.

## Verify locally

Use Node.js 24 and run:

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite generates synthetic statements. The optional `OPAY_TEST_STATEMENT` test remains local and is skipped in CI. Do not commit a personal statement, exported transaction data, or screenshots containing financial details.

## Push to GitHub

Create an empty GitHub repository under your preferred account. Review the files before publishing, then commit and push the source:

```sh
git init -b main
git add .
git diff --cached --stat
git commit -m "Build local-first Opay Wrapped"
git remote add origin https://github.com/YOUR_ACCOUNT/opay-wrapped.git
git push -u origin main
```

Replace `YOUR_ACCOUNT` and the repository name with your own. If the folder is already a Git repository, use its existing branch and remote instead of initializing it again. Sign in with your preferred GitHub credential manager or `gh auth login`; no GitHub token belongs in the application source.

GitHub Actions runs tests and a production build on pushes and pull requests. Its token has read-only repository permissions and its tests do not use a personal statement.

## Deploy on Vercel

1. Sign in to Vercel and choose **Add New → Project**.
2. Import the GitHub repository and keep the repository root as the root directory.
3. Set **Node.js Version** to **24.x**. Vercel supports Node.js 24 for builds; see its [supported Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).
4. Confirm the checked-in configuration: **Vite**, install **`npm ci`**, build **`npm run build`**, output **`dist`**. No environment variables are required.
5. Deploy, then test the live site with a synthetic statement before sharing the URL.

Future pushes to the connected production branch deploy automatically. Pull requests receive preview deployments. Vercel's Git integration deploys independently of the CI workflow; configure deployment checks or protection in the Vercel project if you require CI to pass before release.

Alternatively, after signing in with the [Vercel CLI](https://vercel.com/docs/cli), run `vercel` for a preview and `vercel --prod` for production. Both commands publish the source and trigger a build.

## Hosting details

`vercel.json` sets production security headers, blocks framing, and permits scripts, workers, and fetches only from the app's origin. Vercel uses that configuration; `public/_headers` is supplied for hosts that understand the `_headers` format. See [Vercel's configuration reference](https://vercel.com/docs/project-configuration/vercel-json).

The build copies PDF.js CMaps, fonts, and decoder files from the pinned npm dependency into `public/pdf-assets`, so no CDN is required to parse a statement. Vite's hashed bundles receive immutable caching. The PDF.js support files keep their original filenames and must revalidate. No catch-all rewrite replaces missing worker or decoder URLs with HTML.

`.vercelignore` excludes personal PDF/spreadsheet files, environment files, local credentials, dependencies, build output, and browser reports from CLI uploads. This complements `.gitignore`; it cannot remove a sensitive file already pushed to GitHub.

Keep third-party analytics, session replay, and error-reporting scripts off this page. Disable the Vercel Toolbar for shared previews if it injects scripts that conflict with the site's content security policy. The host can still receive ordinary site access metadata such as IP addresses, but statement bytes and extracted transactions stay in the browser.

For a release check, verify that the landing page loads, a synthetic statement processes, sound works after a click, story navigation works, and the selected story downloads as a PNG. Check the browser Network panel for missing worker/font files and confirm the response includes `Content-Security-Policy` and `X-Content-Type-Options: nosniff`.
