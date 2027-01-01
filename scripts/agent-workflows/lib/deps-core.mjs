// Local dependency resolver behind the l-zudo-bump and l-deps-bump skills.
// Pure planning over manifests, workspace policy and registry packuments, so
// every decision is reproducible from fixtures; only deps-resolve.mjs touches
// the network or the file system.

import { compareVersions, isPrerelease, isSupportedRange, parseVersion, prereleaseLine, satisfies } from "./semver.mjs";

export const BUMPED_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"];
export const CHECKED_FIELDS = ["peerDependencies"];

// pnpm 11 applies a one-day minimumReleaseAge when the workspace sets none.
export const DEFAULT_MINIMUM_RELEASE_AGE_MINUTES = 1440;

// create-zudo-doc is the unscoped member of the ADR-003 version family.
const FIRST_PARTY_UNSCOPED = new Set(["create-zudo-doc"]);

export function isFirstParty(name) {
  return name.startsWith("@takazudo/") || FIRST_PARTY_UNSCOPED.has(name);
}

/** Classify one manifest spec. Only `pinned` specs are ever rewritten. */
export function classifySpec(spec) {
  const text = String(spec ?? "").trim();
  if (text.startsWith("workspace:")) return { kind: "workspace" };
  if (/^(file|link|portal|catalog|git|git\+[a-z]+|https?|github):/u.test(text) || /^[^@\s][^\s]*\/[^\s]+$/u.test(text)) {
    return { kind: "non-registry" };
  }
  if (text.startsWith("npm:")) {
    const body = text.slice(4);
    const at = body.lastIndexOf("@");
    if (at <= 0) return { kind: "alias", target: body, inner: { kind: "floating" }, innerSpec: "" };
    const innerSpec = body.slice(at + 1);
    return { kind: "alias", target: body.slice(0, at), innerSpec, inner: classifySpec(innerSpec) };
  }
  if (text === "" || text === "*" || /^[xX]$/u.test(text)) return { kind: "floating" };
  const pinned = /^(\^|~|=)?(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z-.]+)?(?:\+[0-9A-Za-z-.]+)?)$/u.exec(text);
  if (pinned) {
    const version = pinned[2].replace(/^v/u, "");
    return { kind: "pinned", operator: pinned[1] === "=" ? "" : (pinned[1] ?? ""), version, line: prereleaseLine(version) };
  }
  if (/^[A-Za-z][\w.-]*$/u.test(text)) return { kind: "tag", tag: text };
  return { kind: "range" };
}

/** Minimal reader for the pnpm-workspace.yaml keys the resolver needs. */
export function parseWorkspacePolicy(yaml) {
  const policy = { minimumReleaseAge: null, minimumReleaseAgeExclude: [], trustPolicyExclude: [] };
  let list = null;
  for (const rawLine of String(yaml ?? "").split(/\r?\n/u)) {
    const line = rawLine.replace(/\s+#.*$/u, "");
    if (/^\s*#/u.test(rawLine) || line.trim() === "") continue;
    const key = /^([A-Za-z][\w-]*):\s*(.*)$/u.exec(line);
    if (key) {
      list = null;
      if (key[1] === "minimumReleaseAge" && key[2] !== "") policy.minimumReleaseAge = Number(key[2]);
      if ((key[1] === "minimumReleaseAgeExclude" || key[1] === "trustPolicyExclude") && key[2] === "") list = key[1];
      continue;
    }
    const item = /^\s+-\s+(.+)$/u.exec(line);
    if (item && list) policy[list].push(item[1].trim().replace(/^(['"])(.*)\1$/u, "$2"));
  }
  return policy;
}

function matchesPattern(pattern, name, version) {
  const at = pattern.lastIndexOf("@");
  let namePart = pattern;
  let versions = null;
  if (at > 0) {
    namePart = pattern.slice(0, at);
    versions = pattern.slice(at + 1).split("||").map((entry) => entry.trim());
  }
  const nameMatches = namePart.endsWith("/*") ? name.startsWith(namePart.slice(0, -1)) : namePart === name;
  if (!nameMatches) return false;
  return versions === null || (version !== undefined && versions.includes(version));
}

/** Is this exact version exempt from the workspace's release-age window? */
export function isReleaseAgeExempt(policy, name, version) {
  return policy.minimumReleaseAgeExclude.some((pattern) => matchesPattern(pattern, name, version));
}

/** Versions of a packument that are old enough (or exempt) and not deprecated. */
export function eligibleVersions(packument, { name, policy, now }) {
  const ageMinutes = policy.minimumReleaseAge ?? DEFAULT_MINIMUM_RELEASE_AGE_MINUTES;
  const cutoff = now.getTime() - ageMinutes * 60_000;
  const held = [];
  const eligible = [];
  for (const version of Object.keys(packument.versions ?? {})) {
    if (!parseVersion(version)) continue;
    if (packument.versions[version]?.deprecated) continue;
    if (isReleaseAgeExempt(policy, name, version)) {
      eligible.push(version);
      continue;
    }
    const published = Date.parse(packument.time?.[version] ?? "");
    if (Number.isNaN(published) || published > cutoff) held.push(version);
    else eligible.push(version);
  }
  return { eligible, held };
}

function highest(versions) {
  return versions.reduce((best, version) => (best === null || compareVersions(version, best) > 0 ? version : best), null);
}

/**
 * Choose the target for one pinned dependency.
 * zudo mode follows the channel the pin already tracks (a prerelease line or
 * stable, any major). deps mode stays compatible: same major (same minor
 * below 1.0.0) for `minor`, same major.minor for `patch`, stable only.
 */
export function chooseTarget({ mode, level = "minor", spec, packument, name, policy, now }) {
  const notes = [];
  const { eligible, held } = eligibleVersions(packument, { name, policy, now });
  const current = parseVersion(spec.version);
  let candidates;
  if (spec.line !== null) {
    if (mode === "deps") return { action: "skip", reason: `prerelease pin on the ${spec.line || "numeric"} line; use l-zudo-bump or pin by hand`, notes };
    candidates = eligible.filter((version) => prereleaseLine(version) === spec.line);
    const newestStable = highest(eligible.filter((version) => !isPrerelease(version)));
    const newestLine = highest(candidates);
    if (newestStable && newestLine && compareVersions(newestStable, newestLine) > 0) {
      notes.push(`graduation: latest stable ${newestStable} is above the newest ${spec.line} release ${newestLine}`);
    }
    const tagged = packument["dist-tags"]?.[spec.line];
    if (tagged && newestLine && compareVersions(tagged, newestLine) < 0) notes.push(`stale tag: ${spec.line} points at ${tagged}`);
  } else {
    candidates = eligible.filter((version) => !isPrerelease(version));
    if (mode === "deps") {
      candidates = candidates.filter((version) => {
        const v = parseVersion(version);
        if (v.major !== current.major) return false;
        if (level === "patch" || current.major === 0) return v.minor === current.minor;
        return true;
      });
    }
  }
  const target = highest(candidates);
  const newerHeld = held.filter((version) => compareVersions(version, target ?? spec.version) > 0 && (spec.line === null ? !isPrerelease(version) : prereleaseLine(version) === spec.line));
  if (newerHeld.length > 0) {
    const ageMinutes = policy.minimumReleaseAge ?? DEFAULT_MINIMUM_RELEASE_AGE_MINUTES;
    notes.push(`held by the ${ageMinutes}-minute release-age window: ${newerHeld.sort(compareVersions).join(", ")}`);
  }
  if (target === null || compareVersions(target, spec.version) <= 0) return { action: "up-to-date", target: spec.version, notes };
  return { action: "bump", target, notes };
}

/**
 * Build the whole plan in one pass: each package is resolved once, every
 * manifest that declares it moves to the same target, and peers are checked
 * against the combined result.
 */
export function planBumps({ manifests, packuments, policies, mode, level = "minor", only = [], now }) {
  const rows = [];
  const occurrences = new Map();
  for (const manifest of manifests) {
    for (const field of [...BUMPED_FIELDS, ...CHECKED_FIELDS]) {
      for (const [name, spec] of Object.entries(manifest.json[field] ?? {})) {
        const classified = classifySpec(spec);
        const registryName = classified.kind === "alias" ? classified.target : name;
        const effective = classified.kind === "alias" ? classified.inner : classified;
        const selected = mode === "zudo" ? isFirstParty(registryName) : !isFirstParty(registryName);
        if (!selected || (only.length > 0 && !only.includes(name) && !only.includes(registryName))) continue;
        const entry = { manifest: manifest.path, lockDir: manifest.lockDir, field, name, registryName, spec, classified, effective };
        if (!occurrences.has(registryName)) occurrences.set(registryName, []);
        occurrences.get(registryName).push(entry);
      }
    }
  }

  const targets = new Map();
  for (const [registryName, entries] of [...occurrences].sort(([a], [b]) => a.localeCompare(b))) {
    const packument = packuments.get(registryName);
    for (const entry of entries) {
      const row = { ...entry, action: "skip", target: null, notes: [] };
      delete row.classified;
      delete row.effective;
      rows.push(row);
      if (CHECKED_FIELDS.includes(entry.field)) {
        row.action = "check";
        continue;
      }
      if (entry.effective.kind !== "pinned") {
        row.reason = { workspace: "workspace protocol", "non-registry": "not a registry spec", floating: "floating spec", tag: `dist-tag "${entry.effective.tag}" floats already`, range: "complex range left as written" }[entry.effective.kind] ?? entry.effective.kind;
        continue;
      }
      if (!packument || packument.error) {
        row.action = "error";
        row.reason = `registry lookup failed: ${packument?.error ?? "no packument"}`;
        continue;
      }
      const policy = policies.get(entry.lockDir);
      const choice = chooseTarget({ mode, level, spec: entry.effective, packument, name: registryName, policy, now });
      row.action = choice.action;
      row.notes = choice.notes;
      if (choice.reason) row.reason = choice.reason;
      if (choice.action === "bump" || choice.action === "up-to-date") row.target = choice.target;
      if (choice.action === "bump") {
        const newSpec = `${entry.effective.operator}${choice.target}`;
        row.newSpec = entry.classified.kind === "alias" ? `npm:${registryName}@${newSpec}` : newSpec;
      }
    }
    const planned = rows.filter((row) => row.registryName === registryName && row.action === "bump").map((row) => row.target);
    const distinct = [...new Set(planned)];
    if (distinct.length > 1) {
      for (const row of rows.filter((r) => r.registryName === registryName && r.action === "bump")) {
        row.action = "error";
        row.reason = `divergent targets ${distinct.join(", ")} across manifests`;
      }
    } else if (distinct.length === 1) {
      targets.set(registryName, distinct[0]);
    }
  }

  // Effective version after the plan, per package (planned target, else the current pin).
  const effectiveVersion = new Map();
  for (const row of rows) {
    if (BUMPED_FIELDS.includes(row.field) && row.action !== "error") {
      const version = targets.get(row.registryName) ?? classifySpec(row.spec).version;
      if (version) effectiveVersion.set(row.registryName, version);
    }
  }

  const peerProblems = [];
  for (const [registryName, target] of targets) {
    const peers = packuments.get(registryName)?.versions?.[target]?.peerDependencies ?? {};
    for (const [peer, range] of Object.entries(peers)) {
      const version = effectiveVersion.get(peer);
      if (!version) continue;
      if (!isSupportedRange(range)) {
        peerProblems.push({ severity: "warning", message: `${registryName}@${target} peer ${peer}@"${range}" could not be evaluated` });
      } else if (!satisfies(version, range)) {
        peerProblems.push({ severity: "error", package: registryName, message: `${registryName}@${target} needs ${peer}@"${range}" but the plan leaves ${peer} at ${version}` });
      }
    }
  }
  for (const row of rows.filter((r) => r.action === "check")) {
    const target = targets.get(row.registryName);
    if (!target) continue;
    const range = row.spec;
    if (isSupportedRange(range) && !satisfies(target, range)) {
      peerProblems.push({ severity: "error", package: row.registryName, message: `${row.manifest} declares peer ${row.name}@"${range}", which ${target} does not satisfy; change the published peer range deliberately` });
    }
  }
  for (const problem of peerProblems.filter((p) => p.severity === "error")) {
    for (const row of rows.filter((r) => r.registryName === problem.package && r.action === "bump")) {
      row.action = "error";
      row.reason = problem.message;
    }
  }

  const bumps = rows.filter((row) => row.action === "bump");
  const errors = rows.filter((row) => row.action === "error");
  const lockDirs = [...new Set(bumps.map((row) => row.lockDir))].sort();
  const resolvedPackages = [...occurrences]
    .filter(([, entries]) => entries.some((entry) => BUMPED_FIELDS.includes(entry.field) && entry.effective.kind === "pinned"))
    .map(([name]) => name)
    .sort();
  return { rows, bumps, errors, peerProblems, lockDirs, resolvedPackages };
}

function fieldRange(text, field) {
  const match = new RegExp(`"${field}"\\s*:\\s*\\{`, "u").exec(text);
  if (!match) return null;
  let depth = 0;
  for (let index = match.index + match[0].length - 1; index < text.length; index += 1) {
    if (text[index] === "{") depth += 1;
    else if (text[index] === "}") {
      depth -= 1;
      if (depth === 0) return [match.index, index + 1];
    }
  }
  return null;
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** Rewrite one manifest's text in place, keeping its formatting. Throws on any mismatch. */
export function applyEditsToText(text, edits) {
  let next = text;
  for (const edit of edits) {
    const range = fieldRange(next, edit.field);
    if (!range) throw new Error(`${edit.field} not found`);
    const block = next.slice(range[0], range[1]);
    const pattern = new RegExp(`("${escapeRegExp(edit.name)}"\\s*:\\s*)"${escapeRegExp(edit.spec)}"`, "u");
    if (!pattern.test(block)) throw new Error(`${edit.field}.${edit.name} is not "${edit.spec}"`);
    next = next.slice(0, range[0]) + block.replace(pattern, `$1"${edit.newSpec}"`) + next.slice(range[1]);
  }
  const before = JSON.parse(text);
  const after = JSON.parse(next);
  for (const edit of edits) {
    if (after[edit.field]?.[edit.name] !== edit.newSpec) throw new Error(`${edit.field}.${edit.name} did not become ${edit.newSpec}`);
    before[edit.field][edit.name] = edit.newSpec;
  }
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("rewrite changed more than the planned specs");
  return next;
}

/** Compare two `pnpm audit --json` documents by advisory. */
export function diffAudits(before, after) {
  const index = (document) => {
    const map = new Map();
    for (const advisory of Object.values(document?.advisories ?? {})) {
      map.set(`${advisory.module_name}#${advisory.github_advisory_id ?? advisory.id}`, {
        module: advisory.module_name,
        id: advisory.github_advisory_id ?? advisory.id,
        severity: advisory.severity,
        title: advisory.title,
      });
    }
    return map;
  };
  const a = index(before);
  const b = index(after);
  return {
    introduced: [...b].filter(([key]) => !a.has(key)).map(([, value]) => value),
    resolved: [...a].filter(([key]) => !b.has(key)).map(([, value]) => value),
    unchanged: [...b].filter(([key]) => a.has(key)).map(([, value]) => value),
  };
}

/** Lines in pin records that still name a bumped package's old version. */
export function findPinMentions(files, bumps) {
  const mentions = [];
  const olds = new Map();
  for (const row of bumps) {
    const old = classifySpec(row.spec);
    const version = old.kind === "alias" ? old.inner.version : old.version;
    if (version) olds.set(row.registryName, { version, target: row.target });
  }
  for (const { path, text } of files) {
    text.split(/\r?\n/u).forEach((line, index) => {
      for (const [name, { version, target }] of olds) {
        if (line.includes(name) && new RegExp(`(^|[^\\d.])${escapeRegExp(version)}($|[^\\d])`, "u").test(line)) {
          mentions.push({ path, line: index + 1, name, from: version, to: target });
        }
      }
    });
  }
  return mentions;
}
