// The existing documentation Worker serves the ZFB static build unchanged.
// Production uses the established custom domain and has no workers.dev routes.
export default {
  worker: {
    name: "zudo-circuit-doc",
    compatibilityDate: "2026-09-27",
    domains: ["zudo-circuit-doc.zudolab.dev"],
    workersDev: false,
    previewUrls: false,
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
    },
  },
};
