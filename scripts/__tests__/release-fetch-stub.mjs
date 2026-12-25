// Preloaded (--import) by release-cli.test.mjs: replaces fetch with answers in
// the exact shapes npm and GitHub use. Any other request throws.
import { readFileSync, writeFileSync } from "node:fs";

const file = process.env.RELEASE_STUB_STATE;
const reply = (status, body) => new Response(JSON.stringify(body), { status });

globalThis.fetch = async (url, { method = "GET", body } = {}) => {
  const { hostname, pathname, searchParams } = new URL(url);
  const state = JSON.parse(readFileSync(file, "utf8"));

  if (hostname === "registry.npmjs.org" && method === "GET") {
    const [name, version] = pathname.slice(1).split("/").map(decodeURIComponent);
    const versions = state.npm[name];
    if (state.broken.includes(name)) return version ? reply(404, "Not Found") : reply(503, "");
    if (!versions) return version ? reply(404, "Not Found") : reply(404, { error: "Not found" });
    if (version && versions.includes(version)) return reply(200, { name, version, dist: {} });
    if (version) return reply(404, `version not found: ${version}`);
  }

  if (hostname === "api.github.com") {
    const route = pathname.replace("/repos/Takazudo/zudo-circuit-doc", "");
    if (method === "GET" && route.startsWith("/releases/tags/")) {
      const found = state.releases[decodeURIComponent(route.slice("/releases/tags/".length))];
      return found ? reply(200, found) : reply(404, { message: "Not Found" });
    }
    if (method === "GET" && route === "/actions/runs") {
      const run = { name: "CI Core", path: ".github/workflows/ci-core.yml", event: "push", status: "completed", conclusion: "success" };
      return reply(200, { workflow_runs: [{ ...run, head_sha: searchParams.get("head_sha") }] });
    }
    if (method === "GET" && /^\/actions\/workflows\/[^/]+\/runs$/u.test(route)) return reply(200, { workflow_runs: [] });
    if (method === "POST" && route === "/releases") {
      const release = { ...JSON.parse(body), html_url: "https://example/release" };
      state.releases[release.tag_name] = release;
      state.posts.push(release);
      writeFileSync(file, JSON.stringify(state));
      return reply(201, release);
    }
  }
  throw new Error(`unexpected request in test: ${method} ${url}`);
};
