/** Finds the character that --character means, among whoever has lines or words. */
import { SettingsError } from "@passtivus/core";
import { suggest } from "./suggest.ts";

/** "Uncle Leo", "uncle leo" and "uncle-leo" are all the same person. */
export function characterKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * The name as the credits have it. If there's none, it throws: `problem`, then whoever was
 * probably meant, or else `advice`.
 */
export function findCharacter(
  typed: string,
  names: Iterable<string>,
  { problem, advice }: { readonly problem: string; readonly advice: string },
): string {
  const byKey = new Map([...names].map((name) => [characterKey(name), name]));
  const key = characterKey(typed);
  const found = byKey.get(key);
  if (found !== undefined) return found;
  const close = byKey.get(suggest(key, [...byKey.keys()]) ?? "");
  throw new SettingsError(
    `${problem} "${typed}". ${close === undefined ? advice : `Did you mean ${close}?`}`,
  );
}
