const REPOSITORY = "https://github.com/foxbitsoftware/passtivus";
const FILES = "https://raw.githubusercontent.com/foxbitsoftware/passtivus";

/** Links and pictures, in Markdown or HTML: what comes before the target, and the target. */
const LINK = /(!?\[[^\]]*\]\(|\b(?:src|href)=")([^)"\s]+)/g;

/**
 * Makes links to files in this repository work anywhere, for the README's copy on npm. Links
 * within the page stay as they are.
 */
export function absoluteLinks(markdown: string): string {
  return markdown.replace(LINK, (link, before: string, target: string) => {
    if (isElsewhere(target) || target.startsWith("#")) return link;
    const isPicture = before.startsWith("!") || before.startsWith("src");
    return `${before}${isPicture ? `${FILES}/main` : `${REPOSITORY}/blob/main`}/${target}`;
  });
}

/** Where the links in a Markdown file lead, leaving out what's in code. */
export function linksIn(markdown: string): string[] {
  const text = markdown.replace(/^```.*?^```$/gms, "").replace(/`[^`\n]*`/g, "");
  return [...text.matchAll(LINK)].map(([, , target = ""]) => target);
}

/** Whether a link leads to another site. */
export function isElsewhere(target: string): boolean {
  return /^[a-z][a-z+.-]*:/i.test(target);
}

/** The names that GitHub gives a file's headings, to link to. */
export function anchorsIn(markdown: string): string[] {
  const text = markdown.replace(/^```.*?^```$/gms, "");
  return [...text.matchAll(/^#+ (.+)$/gm)].map(([, heading = ""]) =>
    heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_ -]/gu, "")
      .replaceAll(" ", "-"),
  );
}
