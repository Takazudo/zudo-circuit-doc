# zudo-circuit-doc brand

The official docs site (`doc/`) uses the approved chip mark and the 01-pcb-traces
social card. Generated circuit projects (`packages/create-zudo-circuit-doc`,
`examples/`) keep the scaffold favicon.

## Files

| File | Contents |
| --- | --- |
| `source/social-card.svg` | Approved 1200 × 630 path-only OGP source |
| `source/render-social-card.cjs` | Rasterizes the SVG to `public/img/social-card.png` |
| `public/img/social-card.png` | 1200 × 630 opaque PNG (`og:image`, `twitter:image`) |
| `public/favicon.svg` | Chip mark; `#111111`, or `#ffffff` under `prefers-color-scheme: dark` |
| `public/favicon.ico` | Black mark on white backing, frames 16/32/48 |
| `public/favicon-16x16.png`, `public/favicon-32x32.png` | Black mark on white backing |
| `public/apple-touch-icon.png` | 180 × 180, black mark on white with padding |

Normal docs builds use the committed files and need none of the render tools.

## Regenerating the social card

From the repository root, install the optional rendering tools into a temporary
directory:

```sh
social_tools="$(mktemp -d)"
npm install --prefix "$social_tools" --no-save --package-lock=false \
  @resvg/resvg-js@2.6.2 sharp@0.35.6
NODE_PATH="$social_tools/node_modules" node doc/brand/source/render-social-card.cjs
```

The renderer rasterizes the SVG at 3600 px wide with resvg, then uses sharp to
remove the alpha channel, resize to 1200 px wide and encode an opaque PNG.
