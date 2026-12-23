import { readdirSync } from "node:fs";

/**
 * The names of the folders in packages/. Only folders: Finder leaves a file called .DS_Store in
 * every folder that it has shown.
 */
export function packageFolders(root: string): string[] {
  return readdirSync(`${root}packages`, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name);
}
