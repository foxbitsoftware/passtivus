/**
 * Where the transcripts come from, pinned to one commit and checked by hash, so
 * everyone builds from exactly the same files. To move to a newer version, change
 * the commit, the sizes and the hashes together, then rebuild with --update.
 */

export interface SourceFile {
  readonly name: string;
  readonly bytes: number;
  readonly sha256: string;
}

const REPOSITORY = "4m4n5/the-seinfeld-chronicles";
const COMMIT = "a0846b42d77b48efc0fab59e2949af1b413bbaf1";

export const SOURCE = {
  /** Recorded in the built pools, so a pool can be traced to its transcripts. */
  id: `github.com/${REPOSITORY}@${COMMIT}`,
  baseUrl: `https://raw.githubusercontent.com/${REPOSITORY}/${COMMIT}/`,
  scripts: {
    name: "scripts.csv",
    bytes: 4_524_073,
    sha256: "7772cbb8ba00b27229ebe3b9f89ecced8ce1064731a2bd2112c81e7386b3051f",
  },
  episodes: {
    name: "episode_info.csv",
    bytes: 14_456,
    sha256: "4f5883e2541c6eb0c33bb9bfe6875cb4aac20395cba8f5e6cf661ecff72e777f",
  },
} as const satisfies {
  id: string;
  baseUrl: string;
  scripts: SourceFile;
  episodes: SourceFile;
};
