# NyayaCheck architecture

NyayaCheck checks whether each Supreme Court citation in a legal draft supports the claim it is cited for.

Status (18 December 2026): corpus, pipeline stages 1–5, the report UI with PDF and JSON export, the development and held-out test sets and the evaluation scripts are built. The final 3-sample evaluation is pending.

## Corpus (built)

1. **Metadata.** One parquet file per year (1950–2026) from the public dataset. `scripts/build-index.ts` loads it into SQLite (`data/corpus.db`): 38,429 judgments, searchable by neutral citation, S.C.R. citation and party names.
2. **Judgments on demand.** The PDF is downloaded the first time it is needed and cached in `data/raw/pdf/`. The parsed paragraphs are cached in SQLite, so each judgment is fetched and parsed once.
3. **Paragraph splitter** (`src/read/paragraphs.ts`). Splits a report into numbered paragraphs and marks who wrote each block: `judgment` (the Court), `headnote` (the law reporter), `footnote`, `preamble` or `trailer`. Only `judgment` text can ever support a claim.

## Pipeline (built, `src/pipeline.ts`)

| Stage | File | What it does | Model call? |
|---|---|---|---|
| 1 Extract | `extract/clean.ts`, `extract/mentions.ts`, `extract/propositions.ts` | Text cleanup for PDF damage, then regex finds case names and citations (neutral, every S.C.R. form, SCC, SCC OnLine, AIR, plus High Court and foreign reporters). "X (supra)" and short names are linked to the full citation elsewhere in the document. One call says what each is cited for; code checks the words really are in the draft, else falls back to the surrounding sentence. A long document is sent in sections (only the paragraphs around the citations being graded). | 1 per document, or 1 per section (gpt-oss-20b) |
| 2 Resolve | `resolve/resolve.ts` | Exact citation lookup; an S.C.R. pinpoint page is matched to the report whose page range contains it. Else party names (abbreviations expanded, small OCR typos allowed) plus year. An unknown neutral citation is NOT_FOUND even if the names match. Several matches = UNCLEAR, never a guess. High Court and foreign citations = OUTSIDE_COVERAGE. | none |
| 3 Read | `read/tags.ts`, `read/roles.ts`, `blackboard/blackboard.ts` | Each candidate paragraph gets a role (FACTS, COUNSEL_ARGUMENT, ISSUE, ANALYSIS, HOLDING, OBITER, DISSENT) and a summary, cached per paragraph. A rule-based check for "learned counsel submitted…" overrides the model. Findings go onto an Irys blackboard with provenance (judgment, paragraph, model, prompt version). | 1 per 8 new paragraphs (gpt-oss-20b) |
| 4 Retrieve | `retrieve/retrieve.ts` | BM25 (SQLite FTS5, with 6-letter prefixes for long words so "presumption" also finds "presumed") top 10 of the Court's paragraphs, plus its "we hold / we answer" conclusion paragraphs. | none |
| 5 Grade | `grade/grade.ts` | One strict-JSON call per sample, then rules R1–R3 in code. | GRADER_SAMPLES per citation (gpt-oss-120b) |

Server rules: R1 the quote must be in the chosen paragraph (whitespace, quote marks and dashes normalised), else UNCLEAR. R2 counsel's argument or a dissent can never be SUPPORTED (becomes NOT_SUPPORTED); obiter becomes PARTLY_SUPPORTED. R3 samples that disagree give UNCLEAR and show every answer, except a split only between NOT_SUPPORTED and CONTRADICTED, which gives NOT_SUPPORTED (every check agrees the citation is wrong). R4 is in the prompt only. R5 NOT_FOUND and OUTSIDE_COVERAGE are never graded. The grader is told that a point the Court expressly leaves open ("unnecessary to decide") is at most PARTLY_SUPPORTED. R6 an answer with no paragraph and quote we can check is never shown with the model's own explanation: a NOT_SUPPORTED answer without evidence only says that none of the paragraphs read states the claim.

Long documents (up to 500,000 characters): every citation is found and matched; the first `GRADE_LIMIT` (10) found judgments are graded, the rest show as NOT_CHECKED with a "Check this citation" button that grades only that one (`POST /api/check` with `only: [id]`). Older reports with no paragraph numbers, or that number only their final directions, are split into passages from the author line on and shown as "Unnumbered passage, page N"; a paragraph number is never invented.

Caching: every model answer is cached in SQLite under a hash of the prompt (the prompt itself is not stored), so a repeat run makes no Groq calls. Extraction is not cached by default because its answer contains the user's text.

Blackboard: the Irys Stateful Swarms MCP server (`@iqidis/blackboard-mcp`, https://github.com/dl1683/irys-stateful-swarms, MIT) runs as a child process. One board per judgment, stored in `data/.blackboard/`. Only findings about public judgment text are written there, never the user's draft.

The report shows the board, not just a claim that it exists. Each citation card has a "Blackboard findings" panel: for every paragraph retrieved for that claim it shows the board's entry (entry id, worker model, prompt version, the one-line finding), the final role used for grading, which paragraph the result rests on, and where NyayaCheck's counsel/Court-voice rule overrode the model's label. The server reads the board's own `state.json` (the MCP server's documented plain-JSON store) because its read tools return formatted text meant for agents.

## Where NyayaCheck sits next to Irys

Irys's own cite-check (Workbench docs, read 17 Dec 2026) already checks existence, format, and "what the text claims the case held", for U.S. case law, with Pass / Warning / Fail results. NyayaCheck does the same kind of check for Indian Supreme Court judgments and goes one level deeper: six labels, the paragraph number, an exact quote the server verifies, and whether that paragraph is the Court's holding or counsel's argument.

Measured on the gold set without the model: stage 1 finds the right citation in all 60 draft sentences; stage 2 resolves all 50 real ones correctly and all 10 fake ones to NOT_FOUND; stage 4 retrieves 63 of the 65 gold evidence paragraphs.

## Test set

`eval/real-matching.json`: 58 citations from 4 real filings, labelled with the right judgment (or OUTSIDE); `npm run real:matching` scores stages 1–2 on them (97%). See `eval/REAL-TESTS.md`.

`eval/gold.json`: 60 citation and proposition pairs. `npm run gold:validate` checks every paragraph number and quote against the stored text. `npm run gold:review` writes `eval/REVIEW.md` for human review.

## Known limits

- Paragraph numbers are from the Supreme Court Reports. SCC numbers can differ.
- SCC, AIR and SCC OnLine citations are not in the dataset metadata, so those resolve by party names.
- Some older reports have OCR errors. Quotes keep them, so they stay verbatim. In 1950s reports the reporter's margin text can sit inside a sentence; R1 then rejects the quote and the result is UNCLEAR (seen on N.P. Ponnuswami, 1952).
- Two different decisions can share one neutral citation (2020 INSC 106). The resolver must treat this as ambiguous.
- NyayaCheck checks what the cited judgment says, not whether it is still good law (an overruled judgment can be SUPPORTED).
- In the test set, only 6 of the 20 SUPPORTED items come from a later judgment citing an earlier one. The other 14 were written from the holding paragraph, so their wording is close to the source and accuracy on them may look higher than on real drafts.

## Data credit

Indian Supreme Court Judgments dataset, CC-BY-4.0, managed by Dattam Labs (https://github.com/vanga/indian-supreme-court-judgments).


**Footnote citations.** A citation printed in a footnote is cited for the footnote's own words after it or, if the footnote is only a pinpoint or more authorities, for the body sentence that carries the footnote marker ("... v. CTO8, as the 'right to have rights'"). This is found in code (`footnoteSpan` in `extract/propositions.ts`), needs a matching marker in the body, and costs no model call.


**Held-out set.** `eval/heldout.json` (27 items, four judgments not in the development set) measures NyayaCheck on judgments it was never tuned on. See `eval/HELDOUT.md`.
