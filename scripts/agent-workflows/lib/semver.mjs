// Minimal SemVer 2.0.0 support for the local dependency resolver: parsing,
// precedence (numeric prerelease identifiers compare numerically, so
// next.10 > next.9) and the npm range subset the repository's manifests use.

const VERSION = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-.]+)?$/u;

export function parseVersion(text) {
  const match = VERSION.exec(String(text ?? "").trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
    raw: String(text).trim().replace(/^v/u, ""),
  };
}

export function isPrerelease(text) {
  const parsed = parseVersion(text);
  return Boolean(parsed && parsed.prerelease.length > 0);
}

/** The prerelease line of a version ("next" for 1.0.0-next.10), or null. */
export function prereleaseLine(text) {
  const parsed = parseVersion(text);
  if (!parsed || parsed.prerelease.length === 0) return null;
  const first = parsed.prerelease[0];
  return /^\d+$/u.test(first) ? "" : first;
}

function compareIdentifiers(a, b) {
  const aNumeric = /^\d+$/u.test(a);
  const bNumeric = /^\d+$/u.test(b);
  if (aNumeric && bNumeric) return Math.sign(Number(a) - Number(b));
  if (aNumeric) return -1;
  if (bNumeric) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareVersions(left, right) {
  const a = typeof left === "string" ? parseVersion(left) : left;
  const b = typeof right === "string" ? parseVersion(right) : right;
  if (!a || !b) throw new Error(`Cannot compare ${JSON.stringify(left)} with ${JSON.stringify(right)}`);
  for (const key of ["major", "minor", "patch"]) {
    if (a[key] !== b[key]) return Math.sign(a[key] - b[key]);
  }
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;
  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    if (a.prerelease[index] === undefined) return -1;
    if (b.prerelease[index] === undefined) return 1;
    const result = compareIdentifiers(a.prerelease[index], b.prerelease[index]);
    if (result !== 0) return result;
  }
  return 0;
}

export function sortVersions(versions) {
  return [...versions].filter((version) => parseVersion(version)).sort(compareVersions);
}

function partial(text) {
  const match = /^v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z-.]+))?$/u.exec(text);
  if (!match) return null;
  const wild = (part) => part === undefined || /^[xX*]$/u.test(part);
  return {
    major: wild(match[1]) ? null : Number(match[1]),
    minor: wild(match[2]) ? null : Number(match[2]),
    patch: wild(match[3]) ? null : Number(match[3]),
    prerelease: match[4] ?? null,
  };
}

function format(major, minor, patch, prerelease) {
  return `${major}.${minor}.${patch}${prerelease ? `-${prerelease}` : ""}`;
}

/** Expand one range token into [operator, version] comparators. */
function expand(token) {
  if (token === "" || token === "*" || /^[xX]$/u.test(token)) return [[">=", "0.0.0"]];
  const op = /^(\^|~|>=|<=|>|<|=)?(.*)$/u.exec(token);
  const operator = op[1] ?? "";
  const p = partial(op[2]);
  if (!p) throw new Error(`Unsupported range token ${JSON.stringify(token)}`);
  if (p.major === null) return [[">=", "0.0.0"]];
  const minor = p.minor ?? 0;
  const patch = p.patch ?? 0;
  const base = format(p.major, minor, patch, p.prerelease);
  if (operator === "^") {
    if (p.major > 0 || p.minor === null) return [[">=", base], ["<", format(p.major + 1, 0, 0, "0")]];
    if (minor > 0 || p.patch === null) return [[">=", base], ["<", format(0, minor + 1, 0, "0")]];
    return [[">=", base], ["<", format(0, 0, patch + 1, "0")]];
  }
  if (operator === "~") {
    if (p.minor === null) return [[">=", base], ["<", format(p.major + 1, 0, 0, "0")]];
    return [[">=", base], ["<", format(p.major, minor + 1, 0, "0")]];
  }
  if (operator === "" || operator === "=") {
    if (p.minor === null) return [[">=", base], ["<", format(p.major + 1, 0, 0, "0")]];
    if (p.patch === null) return [[">=", base], ["<", format(p.major, minor + 1, 0, "0")]];
    return [["=", base]];
  }
  const full = p.minor !== null && p.patch !== null;
  if (full || operator === ">=") return [[operator, base]];
  // npm rounds partial versions: >1.2 means >=1.3.0, <=1.2 means <1.3.0-0, <1.2 means <1.2.0-0.
  const next = p.minor === null ? format(p.major + 1, 0, 0) : format(p.major, minor + 1, 0);
  if (operator === ">") return [[">=", next]];
  if (operator === "<=") return [["<", `${next}-0`]];
  return [["<", `${base}-0`]];
}

/** Comparators for a hyphen range "a - b" (partial b rounds up like npm). */
function hyphen(lower, upper) {
  const low = expand(lower.replace(/^[=v]+/u, ""))[0][1];
  const high = partial(upper.replace(/^[=v]+/u, ""));
  if (!high || high.major === null) return [[">=", low]];
  if (high.minor === null) return [[">=", low], ["<", format(high.major + 1, 0, 0, "0")]];
  if (high.patch === null) return [[">=", low], ["<", format(high.major, high.minor + 1, 0, "0")]];
  return [[">=", low], ["<=", format(high.major, high.minor, high.patch, high.prerelease)]];
}

function test(version, [operator, bound]) {
  const result = compareVersions(version, bound);
  switch (operator) {
    case "=": return result === 0;
    case ">": return result > 0;
    case ">=": return result >= 0;
    case "<": return result < 0;
    case "<=": return result <= 0;
    default: throw new Error(`Unknown operator ${operator}`);
  }
}

/**
 * npm semantics: a prerelease version satisfies a range only when some
 * comparator in the same set names a prerelease of the same major.minor.patch.
 */
export function satisfies(version, range) {
  const parsed = parseVersion(version);
  if (!parsed) return false;
  const sets = String(range ?? "").split("||").map((set) => set.trim());
  return sets.some((set) => {
    const tokens = set.replace(/\s+-\s+/gu, " - ").split(/\s+/u).filter(Boolean);
    let comparators;
    if (tokens.length === 3 && tokens[1] === "-") comparators = hyphen(tokens[0], tokens[2]);
    else comparators = (tokens.length === 0 ? [""] : tokens).flatMap(expand);
    if (!comparators.every((comparator) => test(parsed, comparator))) return false;
    if (parsed.prerelease.length === 0) return true;
    return comparators.some(([, bound]) => {
      const b = parseVersion(bound);
      return b.prerelease.length > 0 && b.prerelease[0] !== "0" && b.major === parsed.major && b.minor === parsed.minor && b.patch === parsed.patch;
    });
  });
}

/** Can this range be evaluated by {@link satisfies}? */
export function isSupportedRange(range) {
  try {
    satisfies("0.0.0", range);
    return true;
  } catch {
    return false;
  }
}
