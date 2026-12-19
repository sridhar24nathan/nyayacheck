# Real-document test, round 1 (17 Dec 2026)

Four real written submissions filed in the Supreme Court, downloaded (with Sridhar's OK) from
Supreme Court Observer into `data/real-tests/` (git-ignored, not redistributed):

| Document | Pages / characters | Citations found by NyayaCheck | Matched to a judgment |
|---|---|---|---|
| Bihar SIR, Vol. 1, Sr Adv Kapil Sibal and Shadan Farasat (2025) | 21 pp / 73,722 | 10 | 1 |
| Rejanish C.B., written submissions (2025) | 240,483 chars | 138 | 38 (+8 ambiguous) |
| Sedition reference, SG Tushar Mehta (2021) | 38 pp / 113,721 | 117 | 22 (+5 ambiguous) |
| Electoral Bonds, SG Tushar Mehta | 378,230 chars | 230 | 39 (+2 ambiguous) |
| **Total** | | **495** | **100 (20%)** |

Only the offline stages were run (text, citation finding, matching). No model calls yet, so the
grading stage has **not** been tested on real filings.

## What broke

1. **Every document is over the 60,000-character limit** (74K to 378K). Real filings would be refused.
2. **Real Supreme Court landmarks were reported "not found"**, although they are in the index:
   Kesavananda Bharati, K.S. Puttaswamy, Romesh Thappar, Rameshwar Dayal, A.K. Roy (in context),
   Chandra Mohan, Dheeraj Mor and others. This is the most serious problem: the tool would hint that
   real cases are fake.

Rough cause breakdown of the 395 unmatched citations (heuristic, for prioritising, not exact):

| Cause | Approx. count | Example |
|---|---|---|
| Name damaged by PDF line breaks, footnote numbers, abbreviations (U.P., T.N., M.P., W.B., Assn., UoI) | 155 | "Chandra Mohan v. State of U.P., AIR 1966 SC 1987" |
| Citation alone, name on another line or earlier in the document | 92 | "(1985) 4 SCC 689" |
| Foreign case (correctly not found, but should say "outside coverage") | 54 | "Buckley v. Valeo", "Citizens United …, 558 U.S. 310" |
| Old S.C.R. formats not recognised, so swallowed into the name | 42 | "1950 SCR 594", "1991 SCR (2) 424", "1961 SCR 876" (pinpoint page) |
| High Court case (correctly not found, should say "outside coverage") | 23 | "AIR 1958 Bom 155", "ILR (1951) 1 P&H 193" |
| Name cut short | 14 | "Patna", "Delhi" for "… v. High Court of Judicature at Patna" |
| Bracketed labels inside names | (in the above) | "K.S. Puttaswamy (Privacy- 9J.) v. Union of India" |

## Fix plan (in order)

1. Recognise all S.C.R. forms (`1950 SCR 594`, `1991 SCR (2) 424`, `[1961] 2 S.C.R. 874`) and match a
   pinpoint page to the judgment whose report starts just before it.
2. Clean PDF text before finding citations: join broken lines, drop footnote markers and page headers.
3. Normalise common abbreviations in party names; strip bracketed labels and stray punctuation.
4. Link a bare citation or a short form ("Puttaswamy (supra)") to the full citation earlier in the document.
5. New result "Outside coverage" for foreign and High Court citations, so a real case is never shown as
   possibly fake.
6. Long documents: find citations section by section instead of refusing over 60,000 characters.
7. Hand-label ~80 citations from these filings as a **matching test set** and report before/after numbers.
8. Then run the full check (with grading) on a sample of citations from each filing, within the free quota.

## Round 2: after the fixes (17 Dec 2026)

All 8 steps above are done. `prepareText` (soft hyphens, "o f", words broken across lines) now runs on every
upload, in the web API and in `npm run check`.

### Matching, on the hand-labelled set (`eval/real-matching.json`, 58 citations, `npm run real:matching`)

| Stage | Correct |
|---|---|
| Before any fix | 21/58 (36%) |
| S.C.R./SCC formats, name cleanup, abbreviation-aware resolver | 49/58 (84%) |
| Supplement volumes, report-year match, bracketed labels, "State" as filler, one-strong-party fallback | 54/58 (93%) |
| Linking "X (supra)" and short names to the full citation elsewhere in the document | **56/58 (97%)** |

The two misses are left on purpose. M02 cites "Satyanarayan Singh" with an S.C.R. page outside the report
it names, so we will not guess. M18 is a footnote-only "1963 SCC OnLine SC 3" with no name.
Of the 9 foreign or High Court citations in the set, 6 are now labelled **Outside coverage**, and the
other 3 are Not found. None is matched to a wrong Supreme Court judgment.

The labels in `real-matching.json` were drafted by Claude and then checked by Claude against the dataset metadata and the filing text (17 Dec 2026). All 58 held. They have not been checked by a lawyer.

### Whole documents (offline stages, `npm run real:offline`)

| Document | Characters | Mentions | Found | Ambiguous | Outside coverage | Not found |
|---|---|---|---|---|---|---|
| Bihar SIR, Vol. 1 | 73,704 | 9 | 8 | 0 | 0 | 1 |
| Rejanish C.B. | 240,376 | 153 | 94 | 24 | 3 | 32 |
| Sedition reference | 113,705 | 171 | 105 | 12 | 23 | 31 |
| Electoral Bonds | 378,194 | 213 | 124 | 6 | 30 | 53 |
| **Total** | | **546** | **331 (61%)** | 42 | 56 | 117 |

Round 1 matched 100 of 495 (20%). The mention counts changed because names are no longer split
into several mentions, and supra references with no full citation are dropped instead of counted.
"Not found" still includes foreign cases with no reporter citation (for example "Buckley v. Valeo"
named without a U.S. citation), so it overstates how many citations are really missing.

### Long documents

The limit is now 500,000 characters, and every citation is found and matched. Only the citations that are
graded go to the model, and in a long document those are the first 10 found judgments (`GRADE_LIMIT`). Each
one is sent with only the paragraphs around it, not the whole filing. The others show as **Not checked yet**
with a "Check this citation" button that grades just that one. This keeps a 378K-character filing within
the free Groq quota.

### Full check with grading: Bihar SIR, Vol. 1 (live Groq run)

| Citation | Result |
|---|---|
| A.C. Jose v. Sivan Pillai (1984) 2 SCC 656 | Supported (unnumbered passage, p. 13: "the powers of the Commission are meant to supplement rather than supplant the law") |
| Lakshmi Charan Sen v. A.K.M. Hassan Uzzaman (1985) 4 SCC 689 | Supported (para 13) |
| Indrajit Barua v. ECI (1985) 4 SCC 722 | Supported |
| Mohinder Singh Gill (1978) 1 SCC 405 | Supported |
| Ashok Kumar (2000) 8 SCC 216 | Supported |
| State Trading Corpn. v. CTO | Partly supported |
| Lal Babu Hussein (1995) 3 SCC 100 | **Not supported**: the Court gives the roll entry "probative value", not a presumption of citizenship |
| N.P. Ponnuswami (1952) | Unclear: the right passage was found, but R1 rejected the quote, because the 1952 report's OCR puts margin text in the middle of the sentence |
| 1963 SCC OnLine SC 3 (footnote only) | Not found |

The first run on this filing found a bug: two older reports (1952 and 1984) have no paragraph numbers
and a garbled author line ("FAZAL ALI,.J."), so the Court's text was never split out and the grader got no
paragraphs. The parser now falls back to page-referenced passages from the author line onwards. They are
shown as "Unnumbered passage, page N", never as an invented paragraph number.

The Lal Babu Hussein result is a candidate real finding, and it needs a lawyer to read paragraph 3
before anyone relies on it.


## Round 3 (18 Dec 2026): Bihar filing re-graded after the parser, R6 and retrieval fixes

Live run of the whole PDF: 9 mentions, 15 Groq calls, 84 s. Labels checked by Claude against the official reports, not by a lawyer.

| Citation | NyayaCheck | Right? |
|---|---|---|
| A.C. Jose (1984) | Supported, quote from the unnumbered reasoning, page 13 | Yes |
| Lakshmi Charan Sen (1985) | Supported, quotes para 13 | **No**: para 13 also says it is "unnecessary for us to decide" whether Article 329(b) covers electoral rolls, so Partly supported. Irys got this right. |
| Inderjit Barua (1985) | Supported | Yes |
| Mohinder Singh Gill (1978), para 92 point | Supported | Yes |
| Ashok Kumar (2000) | Supported, verbatim quote | Yes |
| Lal Babu Hussein (1995) | Not supported, quotes the "procedural requirements" passage | Yes (Irys: Partly; both defensible) |
| State Trading Corpn. | Unclear (R1 rejected the quote) | Safe, but not useful |
| N.P. Ponnuswami (1952) | Unclear | **Wrong proposition**: the citation is in footnote 20, and the extracted "proposition" is the page footer ("DRAWN BY ..."), not the body sentence the footnote supports |
| 1963 SCC OnLine SC 3 | Not found | Correct status, but the proposition is again footnote text (statute extract) |

Open problems found: (1) the grader does not treat an express reservation ("unnecessary to decide") as at most Partly supported; (2) for a citation that appears only in a footnote, the proposition must be the body sentence carrying the footnote marker. Gill para 39 (cited by short name only, "In Mohinder Singh Gill, this Hon'ble Court held") is still not checked separately.

## Round 4 (18 Dec 2026, grade-4 prompt): short Bihar excerpt (paras 11, 47.1, 48)

- Mohinder Singh Gill: SUPPORTED, quote verified. Right.
- Lakshmi Charan Sen: SUPPORTED from para 13 ("preparation and revision of electoral rolls is a continuous process"). The grade-4 rule for points the Court leaves open did not trigger here, because the grader chose para 13 and never looked at the "unnecessary to decide" sentence. Still open.
- Lal Babu Hussein: NOT_SUPPORTED, quoting the Election Commission guidelines from an unnumbered FACTS passage. This is wrong: on 17 Dec the full filing gave PARTLY_SUPPORTED with the presumption passage. When the claim is shorter, retrieval misses that passage. Still open.
- Because of these, the demo video uses the sample draft, not this excerpt. Checked by Claude, not by a lawyer.

## Round 5 (19 Dec 2026, grade-5 prompt): the two open errors fixed

- Lakshmi Charan Sen: the scanned report merges paragraph 13 into 51,000 characters, and the grader's 1,600-character excerpt dropped the sentence "it is unnecessary for us to decide the question whether … Article 329 (b), comprehends the preparation and publication of electoral rolls". The excerpt now always keeps a sentence where the Court leaves a point undecided, when that sentence shares words with the claim (`RESERVATION` in `grade/grade.ts`). Result: PARTLY_SUPPORTED, in 3 of 3 samples.
- Lal Babu Hussein: with 3 samples, all 3 said NOT_SUPPORTED, each resting on the Election Commission guidelines that the Court only reports. New prompt rule: never conclude NOT_SUPPORTED or CONTRADICTED from words the Court only reports; when the Court's own words give the point effect in a milder form ("adequate probative value"), the label is PARTLY_SUPPORTED. Result: PARTLY_SUPPORTED, quoting the Court's direction (para 3).
- Mohinder Singh Gill: still SUPPORTED.
- All three now match Irys's labels on the same filing. Checked by Claude, not by a lawyer.
