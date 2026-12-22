/**
 * Password strength estimates for `passtivus check`. Loading this takes a moment, because
 * of zxcvbn's word lists, so import it only when it's needed.
 */

export {
  createEstimator,
  type Estimate,
  type Grievance,
  type GrievanceKind,
} from "./estimate.ts";
export type { KnownLines } from "./lines.ts";
