/** What matters for a release in a package's package.json. */
export interface Manifest {
  readonly name: string;
  readonly version: string;
  readonly private?: boolean;
  readonly dependencies?: Readonly<Record<string, string>>;
}

/** Such as v1.0.0 or v1.1.0-rc.1. */
const VERSION_TAG = /^v(\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?)$/;

/** Why these packages can't be released under this tag. Empty if they can. */
export function problemsWith(tag: string, packages: readonly Manifest[]): string[] {
  const version = VERSION_TAG.exec(tag)?.[1];
  if (version === undefined) return [`"${tag}" isn't a version tag, such as v1.0.0`];
  const ours = new Set(packages.map(({ name }) => name));
  return packages.flatMap((each) => {
    const problems: string[] = [];
    if (each.private) problems.push(`${each.name} is still marked "private"`);
    if (each.version !== version) {
      problems.push(`${each.name} is at ${each.version}, not ${version}`);
    }
    for (const [name, wanted] of Object.entries(each.dependencies ?? {})) {
      // Anything else would install a mix of versions that was never tested.
      if (ours.has(name) && wanted !== version) {
        problems.push(`${each.name} wants ${name} ${wanted}, not ${version}`);
      }
    }
    return problems;
  });
}
