import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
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

export function seedFixturePages(fixtureDir, generatedContent, destinationRoot) {
  const frozenRoot = path.join(fixtureDir, "upstream", generatedContent);
  mkdirSync(destinationRoot, { recursive: true });
  for (const relativePage of walkFiles(frozenRoot)) {
    const source = fixtureGoldenPath(fixtureDir, path.join(generatedContent, relativePage));
    const destination = path.join(destinationRoot, relativePage);
    mkdirSync(path.dirname(destination), { recursive: true });
    cpSync(source, destination);
  }
}
