import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

export function walkFiles(root) {
  const files = [];
  const directories = [""];
  while (directories.length > 0) {
    const directory = directories.pop();
    for (const entry of readdirSync(path.join(root, directory), { withFileTypes: true })) {
      const relativePath = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) directories.push(relativePath);
      else files.push(relativePath);
    }
  }
  return files.sort();
}

export function fixtureGoldenPath(fixtureDir, relativePath) {
  const expected = path.join(fixtureDir, "expected", relativePath);
  return existsSync(expected) ? expected : path.join(fixtureDir, "upstream", relativePath);
}
