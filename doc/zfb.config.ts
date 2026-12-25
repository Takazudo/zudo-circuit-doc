import { defineConfig } from "zfb/config";
import { zudoDoc } from "@takazudo/zudo-doc/config";

export default defineConfig(
  zudoDoc({
    siteName: "zudo-circuit-doc",
    siteUrl: "https://zudo-circuit-doc.zudolab.dev",
    sitemap: true,
    favicon: {
      svg: "/favicon.svg",
      ico: "/favicon.ico",
      png32: "/favicon-32x32.png",
      png16: "/favicon-16x16.png",
    },
    metaTags: {
      description: true,
      keywords: false,
      ogImage: "/img/social-card.png",
      ogSiteName: true,
      twitterCard: "summary_large_image",
    },
    // Graphite is zudo-doc's default look; the allowlist keeps the other packs out of the build.
    themePack: "graphite",
    themePacks: ["graphite"],
    llmsTxt: true,
    cjkFriendly: true,
    dynamicPageTransition: true,
    docHistory: true,
    sidebarToggle: true,
    tocToggle: true,
    docSources: [
      {
        id: "claude",
        preset: "claude-code",
        root: "../packages/create-zudo-circuit-doc/templates/default/.claude",
        scanRoot: "../packages/create-zudo-circuit-doc/templates/default",
      },
    ],
    changelogs: [
      {
        sourceDir: "src/content/docs/changelog/zudo-model-stage",
        outputFile: "../packages/model-stage/CHANGELOG.md",
        packageName: "@takazudo/zudo-model-stage",
      },
      {
        sourceDir: "src/content/docs/changelog/zudo-circuit-doc",
        outputFile: "../packages/circuit-doc/CHANGELOG.md",
        packageName: "@takazudo/zudo-circuit-doc",
      },
      {
        sourceDir: "src/content/docs/changelog/create-zudo-circuit-doc",
        outputFile: "../packages/create-zudo-circuit-doc/CHANGELOG.md",
        packageName: "create-zudo-circuit-doc",
      },
    ],
    chromeBindingsModule: "./src/chrome-bindings.tsx",
    headerNav: [
      {
        label: "Getting Started",
        path: "/docs/getting-started",
        categoryMatch: "getting-started",
      },
      {
        label: "Concepts",
        path: "/docs/concepts",
        categoryMatch: "concepts",
      },
      {
        label: "Workflows",
        path: "/docs/workflows",
        categoryMatch: "workflows",
      },
      {
        label: "Reference",
        path: "/docs/reference",
        categoryMatch: "reference",
      },
      {
        label: "Claude Skills",
        path: "/docs/claude",
        categoryMatch: "claude",
      },
      {
        label: "Changelog",
        path: "/docs/changelog",
        categoryMatch: "changelog",
      },
    ],
    footer: {
      links: [],
      copyright:
        'Copyright © 2026 Takazudo. Built with <a href="https://zudo-doc.takazudomodular.com/docs/getting-started/">zudo-doc</a>.',
    },
    headerRightItems: [
      { type: "component", component: "theme-toggle" },
      { type: "component", component: "search" },
    ],
  }),
);
