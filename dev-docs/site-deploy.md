# Deploying this documentation site

How this repository's documentation site is published to Cloudflare Workers.

The public documentation site is hosted at [zudo-circuit-doc.zudolab.dev](https://zudo-circuit-doc.zudolab.dev) on Cloudflare Workers. The site is built from `doc/` into `doc/dist/` as static files; this deployment does not run a Worker script or server-side rendering.

## Automatic deploys

Every push to `main` starts the production workflow in `.github/workflows/main-deploy.yml`. You can also start it manually with GitHub Actions' **Run workflow** control. The workflow fetches the full Git history because the site builds its document history, builds the workspace packages and site, then deploys the static assets to the custom domain. It checks the homepage, a getting started page, and a missing page after deployment.

## Cloudflare setup

The repository needs these GitHub Actions secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

The `zudolab.dev` zone must belong to the Cloudflare account identified by `CLOUDFLARE_ACCOUNT_ID`. The API token needs Workers Scripts: Edit and Workers Routes: Write for the `zudolab.dev` zone; Workers Routes: Write is required when the deployment adds or updates a route or custom domain. It also needs DNS: Edit access for that zone. The pinned Cloudflare CLI consumes the existing custom domain declared in `doc/cloudflare.config.ts`. The workflow uses `--no-provision` and does not change the domain or add a workers.dev preview URL.

## Validate locally

After installing the repository dependencies, build and validate the deployment bundle without publishing it:

```sh
pnpm --dir tools/deploy install --frozen-lockfile
pnpm build && pnpm doc:build
node tools/deploy/cf-doc.mjs deploy ./dist --dry-run --no-provision
node tools/deploy/verify-doc-assets.mjs
```

The isolated deployment lock uses `cf` 1.0.0 and does not install Wrangler. The dry run builds the deployable asset bundle without publishing; the parity check compares it byte-for-byte to the existing ZFB output. This repository does not publish a PR Worker preview.

## Roll back

[Restore an earlier deployment](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) from the **Deployments** tab for the `zudo-circuit-doc` Worker in the Cloudflare dashboard. For a CLI rollback, use Wrangler 4.85.0 as a separate operator tool with the retained `doc/wrangler.toml`, not the CI tool workspace. Run `pnpm dlx wrangler@4.85.0 rollback` from `doc/` in the configured Cloudflare account. You can also revert the bad change and let the production workflow redeploy the corrected commit.
