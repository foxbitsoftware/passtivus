# Corpus spike report

**Date:** 2026-12-18
**Source:** The Seinfeld Chronicles, github.com/4m4n5/the-seinfeld-chronicles at commit `a0846b42d77b48efc0fab59e2949af1b413bbaf1`

| File | Size | SHA-256 |
|---|---|---|
| `scripts.csv` | 4,524,073 B | `7772cbb8ba00b27229ebe3b9f89ecced8ce1064731a2bd2112c81e7386b3051f` |
| `episode_info.csv` | 14,456 B | `4f5883e2541c6eb0c33bb9bfe6875cb4aac20395cba8f5e6cf661ecff72e777f` |

**Script:** `tools/corpus-builder/spike.mjs` builds the pools. A separate throwaway script ran zxcvbn-ts 4.3 for the untargeted estimates.

> **These are the spike's numbers, kept as a record.** The finished builder (`npm run corpus:build`) filters more, so its pools are smaller: 4,530 five-word lines (12.1 bits) rather than 6,937, mostly because the spike's generic-line rule missed contractions such as "whats". Current numbers are in PLAN.md §5–7 and `tools/corpus-builder/pools.lock.json`.

**Reproduce:**
```bash
node tools/corpus-builder/spike.mjs corpus/scripts.csv corpus/episode_info.csv <outDir>
```

---

## Headline numbers

| Measure | Result |
|---|---|
| Dialogue rows | 54,616 |
| Sentences after cleaning | 90,948 |
| **Distinct 5-word lines** | **8,718 → 13.1 bits** |
| Distinct 5-word lines, generic ones removed (see below) | 6,937 → 12.8 bits |
| Distinct lines, lengths 4–6 | 25,440 → 14.6 bits |
| Distinct lines, lengths 3–8 | 43,774 → 15.4 bits |
| Words-mode candidates (said ≥ 3 times, 3–9 letters, in the system dictionary) | 4,526 → 12.1 bits/word, so the ≥ 4,096 target is reachable |
| All line pools as JSON | 3.05 MB raw, 1.06 MB gzip |
| The 5-word file alone | 315 KB raw, 101 KB gzip |
| Full build time | ~0.5 s |

### Distinct lines by length

| Words | Occurrences | Distinct | Bits |
|---|---|---|---|
| 3 | 11,030 | 7,625 | 12.9 |
| 4 | 10,781 | 9,145 | 13.2 |
| 5 | 9,300 | 8,718 | 13.1 |
| 6 | 7,771 | 7,577 | 12.9 |
| 7 | 6,124 | 6,054 | 12.6 |
| 8 | 4,676 | 4,655 | 12.2 |
| 9 | 3,480 | 3,472 | 11.8 |
| 10 | 2,705 | 2,700 | 11.4 |

Pool sizes peak at 4–5 words. Longer lines are rarer, so they are *not* stronger: a 10-word line has fewer bits than a 5-word one.

---

## Targeted strength, measured

| Recipe | Bits | Tier |
|---|---|---|
| Bare 5-word line | 12.8 | Refused |
| **Default:** line + 2 digits + 1 symbol at the end | **~23** | Shrinkage |
| Extras at random spots | ~30 | Shrinkage |
| `--length 4-6` + extras at the end | ~24 | Shrinkage |
| Two lines + extras at the end | ~36 | Shrinkage |
| Two lines + extras at random spots | ~45 | Yada yada |
| Words mode, 6 words from ~4,500 | ~73 | Spongeworthy |

---

## Untargeted estimate: zxcvbn can't measure this

zxcvbn-ts results over 400 random default phrases:

| Recipe | p10 | Median | p90 |
|---|---|---|---|
| Bare line | 54 | 62 | 70 |
| Default (extras at the end) | 68 | 76 | 86 |
| Extras at random spots | 74 | 82 | 91 |
| Two lines, extras at the end | 133 | 147 | 161 |
| *6 random corpus words* | *93* | *102* | *111* |

**These numbers are wildly inflated.**
- zxcvbn rates `these pretzels are making me thirsty` plus "47!" at **103 bits**, yet that exact line is a meme that sits in public quote lists.
- zxcvbn treats each word as an independent dictionary pick and doesn't model sentences, so any real sentence looks far stronger than it is.

**Conclusion:** off-the-shelf estimators can't produce a trustworthy untargeted number for real lines. Showing one would mislead people. Building a real one would require a language model trained on general English, which belongs in the backlog. Until then, the honest display is the guaranteed (targeted) number, plus a plain-language note that generic attackers have a harder time than that, by an amount nobody can measure reliably.

This also affects `check`. For anything that looks like a sentence, zxcvbn's score has to be capped or corrected by our own line detection.

---

## Generic lines

A line is "generic" when every word is among the 1,000 most common English words (zxcvbn's English frequency list). For 5-word lines:

| Rule | Generic share | Pool left | Bits |
|---|---|---|---|
| Top 1,000 words | 20% | 6,937 | 12.8 |
| Top 3,000 words | 31% | 6,050 | 12.6 |

The most repeated 5-word lines are exactly this kind: "what are you talking about" (67 times), "what are you doing here" (38), "whats the matter with you" (25).

**Recommendation:** drop generic lines (top-1,000 rule) by default.
- It costs 0.3 bits.
- Every remaining line has at least one word that isn't everyday English, which gives more Seinfeld flavor.
- Those lines are also less likely to sit in generic phrase lists.

---

## Data quirks found

| Quirk | Scale | Fix in the builder |
|---|---|---|
| **S01E01 merges two episodes.** The pilot ("Good News, Bad News") and "The Stakeout" share one ID. | 557 lines vs. a median of 308; 28 mention Vanessa (The Stakeout's love interest) | Find the boundary row and split the episode, so credits are right |
| **Setting/stage rows split across columns.** For example, Character = `[Setting`, Dialogue = `Night club]`. | 510 rows | Drop rows whose speaker starts with `[` or `(` (done in the spike) |
| **Inline stage directions** such as `(pointing at Georges shirt)` | 8,839 rows (16%); 18 unclosed | Strip `(…)` and `[…]`; handle unclosed ones |
| **Speaker variants** such as `JERRY (TO GEORGE)`, `ELAINE + JERRY` | 1,602 raw → 1,096 after cleanup | Strip parentheticals, normalize `+` to `&`; group speakers stay ("Jerry & George") |
| **Missing apostrophes in early seasons** ("dont", "theyre") | Widespread | None needed: normalization removes all apostrophes anyway |
| **Fragments from ellipses.** "I can't believe it, I..." becomes `i cant believe it i`. | Common | Treat `...` as a pause rather than a sentence end, or drop lines ending in a dangling word ("i", "the", "and") |
| **Sentences with digits** | 895 | Dropped, so they never mix with random digits |
| **Two-part episodes** under one ID, with "(1)" in the title | e.g. S05E18 has 730 lines | Fine as is |

**Famous-line check.**
- 11 of 18 well-known lines appear as exact sentences: "these pretzels are making me thirsty" (said 8 times), "serenity now" (13), "hello newman" (15) and others.
- 3 appear only inside longer sentences.
- 4 aren't found verbatim, either because of wording differences or because splitting broke them up.

So detecting famous lines must use substring matching, not exact sentences.

---

## Sample default phrases (raw, before the generic and fragment filters)

```
thats what they tell me 54!         George, "The Slicer" (S09E07)
i wear it under sweaters 84@        George, "The Baby Shower" (S02E10)
so hows cindy the maid 42?          George, "The Maid" (S09E19)
he had to be institutionalized 76!  Jerry, "The Jacket" (S02E03)
theyre a crazy religious cult 49@   Kramer, "The Checks" (S08E07)
im gonna call the cops 39@          Jerry, "The Opera" (S04E09)
george costanza come in here 18#    Jerry, "The Invitations" (S07E24)
i cant believe it i 28#             Susan, "The Opera" (S04E09)   ← ellipsis fragment
```

They read naturally, and the credits work.

---

## Decisions this report suggests

1. **Drop the untargeted number** from the display. Show the guaranteed number, the tier and the "good for" line, plus a note that generic attackers face more work. Move a real language-model estimate to the backlog.
2. **Drop generic lines by default** (top-1,000 rule).
3. **Treat ellipses as pauses**, not sentence ends, and drop dangling fragments.
4. **Split S01E01** into the pilot and "The Stakeout".
5. **Keep JSON per length.** The sizes and the load time are trivial.
