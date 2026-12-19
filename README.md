# NyayaCheck

**Does the judgment you cite actually say that?** NyayaCheck reads every Supreme Court of India judgment cited in a petition, written submission or draft order, and checks, paragraph by paragraph, whether it supports the point it is cited for. Every finding shows the paragraph number and an exact quote that the code has verified against the official report.

> NyayaCheck is a research aid, not legal advice. Always read the judgment yourself.

Built for the IRYS Prove & Build hackathon (Challenge 02) on **Irys Stateful Swarms** (blackboard memory). MIT licence.

---

## The problem

In 2026 the Supreme Court of India started setting aside decisions built on bad AI-generated citations:

- **Pooja Ramesh Singh v. Jammu & Kashmir Bank Ltd., 2026 INSC 668** (2 July 2026): courts must adopt "a zero-tolerance mode" for AI-generated precedents used without verification, and "It is a misconduct on the part of an advocate to cite such judgments without verification" (para 7). The NCLT and NCLAT orders were set aside.
- **Vijay Ghanshyam Gadiya v. Union of India, 2026 INSC 947** (2 September 2026): a customs penalty of Rs. 425,27,99,100 was set aside. The officer had relied on case law that was "either non-existent or have fake citations", and on real judgments that "do not lay down the ratio deduced therefrom" (para 4).

That last failure is the hard one. A citation can be real, correctly formatted and from the right court, and still not support the point. Indian citation tools describe checking that a citation **exists and is accurate**. NyayaCheck checks **whether the cited paragraph says what the draft claims**, and whether that paragraph is the Court's own holding or only a lawyer's argument the Court went on to reject.

Research agrees this is where models fail: on court opinions, models caught 93–100% of wrong-case errors but only 37–61% of wrong-pinpoint errors ("Is this Citation on Point?", AI for Law Workshop at ICML 2026, PMLR 356).

## Who it is for

- **Junior advocates and law-firm associates** checking a draft before filing; **partners** reviewing a junior's draft.
- **Quasi-judicial officers** (tax, customs, tribunals) checking a draft order before signing it. Gadiya was exactly this case.
- **Law students** learning to read judgments for the ratio, not the topic.

## Demo

Paste text or upload a PDF/DOCX. A short submission citing three real judgments:

| Citation | NyayaCheck | Why |
|---|---|---|
| Prakash v. Phulavati (2015) | **Contradicted** · para 23 · Court's holding | Cited for the opposite of what the Court held |
| Lalita Kumari (2013) | **Supported** · para 111 · Court's holding | Quote verified in the directions |
| Pooja Ramesh Singh (2026) | **Supported** · para 7 · Court's holding | Quote verified |

Each card shows the label (colour, icon and text, never colour alone), the claim, the judgment, the paragraph number, the exact quote, the paragraph's role, a two-sentence reason, a link to the official PDF, and the blackboard findings behind the answer. Reports export to **PDF and JSON**.

Long filings work too: a 200-citation written submission is matched in full, the first 10 judgments are graded, and every other card has a "Check this citation" button.

## How it works

```
draft ──► 1 Extract ──► 2 Resolve ──► 3 Read ──► 4 Retrieve ──► 5 Grade ──► report
          citations +    to a real     judgment     paragraphs     strict JSON
          the claim      SC judgment   once, onto   for the        + server rules
          each is for    (or NOT_FOUND) the          claim          R1–R6
                                        blackboard
```

1. **Extract.** Regex finds every citation format used in Indian drafts (neutral, every S.C.R. form, SCC, SCC OnLine, AIR, plus High Court and foreign reporters) and links "(supra)", short names and footnotes to the full citation. One model call says what each citation is cited for, and **code checks that those words really appear in the draft**.
2. **Resolve.** Exact citation lookup in an index of **38,429 Supreme Court judgments**, otherwise party names plus year. Several matches → UNCLEAR, no match → NOT_FOUND, High Court or foreign → OUTSIDE_COVERAGE. **It never guesses a judgment.**
3. **Read (Stateful Swarms blackboard).** The official report is fetched once, split into the Court's numbered paragraphs (headnotes, footnotes and the reporter's text are kept apart), and each relevant paragraph is tagged with its role: FACTS, COUNSEL_ARGUMENT, ISSUE, ANALYSIS, HOLDING, OBITER or DISSENT. The findings go onto an Irys blackboard (`@iqidis/blackboard-mcp`) with provenance: judgment, paragraph, model, prompt version and time. A second citation to the same judgment reuses the board.
4. **Retrieve.** BM25 (SQLite FTS5) over the Court's own paragraphs, plus the paragraphs where it states its conclusions.
5. **Grade.** One strict-JSON call returns a label, a paragraph, an exact quote and a reason. The code then applies its rules:
   - **R1** the quote must really be in that paragraph, or the answer is UNCLEAR;
   - **R2** counsel's argument or a dissent can never be SUPPORTED;
   - **R3** with several samples, any disagreement gives UNCLEAR and shows every answer. One exception: if every check says the citation is wrong and they differ only between NOT_SUPPORTED and CONTRADICTED, the result is NOT_SUPPORTED;
   - **R4** a topic match is never support;
   - **R5** NOT_FOUND is never graded;
   - **R6** an answer with nothing checkable never shows the model's own explanation.

   A point the Court expressly leaves open is at most PARTLY_SUPPORTED.

**Labels:** SUPPORTED · PARTLY_SUPPORTED · NOT_SUPPORTED · CONTRADICTED · NOT_FOUND · OUTSIDE_COVERAGE · UNCLEAR · NOT_CHECKED.

**Safety:** the draft and the judgment text are passed to the model as data, inside tags, with an instruction to ignore any instructions in them. Uploads are held in memory for the request only, never logged or stored. Only findings about public judgment text go onto the blackboard.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Built on Irys Stateful Swarms

NyayaCheck uses the blackboard model from [irys-stateful-swarms](https://github.com/dl1683/irys-stateful-swarms) (MIT), running Irys's own MCP server `@iqidis/blackboard-mcp` as a child process. There is one board per judgment. Reading workers write one observation entry per paragraph (its role and a one-line finding) with provenance, and a second citation to the same judgment reuses those findings instead of reading it again. The grader sees each paragraph's role from these findings. The report shows the board's entries for each citation, so a reader can see what was read, by which model, and which entry the answer rests on.

## Evaluation

Everything is in the repo: the test sets, every raw output, and one command to rescore them. The grader is `openai/gpt-oss-120b` and the paragraph reader is `openai/gpt-oss-20b`, both on Groq.

**Development set** (`eval/gold.json`, 60 citation–claim pairs from real Supreme Court judgments: 20 supported, 15 altered, 10 counsel-argument traps, 5 partly supported, 10 not found). The not-found items are citations that courts have confirmed do not exist, plus real High Court judgments. **No citation in any test set was invented by us.**

Final runs, 19 Dec 2026: prompt `grade-5`, **3 samples per citation (R3 on)**, prompts frozen before the held-out set was scored.

| Measure (95% Wilson interval) | NyayaCheck, development set | Baseline, development set | NyayaCheck, **held-out** | Baseline, held-out |
|---|---|---|---|---|
| Accuracy | **93%** (56/60; 84–97%) | 57% (34/60; 44–68%) | **81%** (22/27; 63–92%) | 63% (17/27; 44–78%) |
| Flagged precision (not supported, contradicted, not found) | **100%** (32/32; 89–100%) | 71% (30/42; 56–83%) | **100%** (12/12; 76–100%) | 62% (13/21; 41–79%) |
| Flagged recall | **91%** (32/35; 78–97%) | 86% (30/35; 71–94%) | **86%** (12/14; 60–96%) | 93% (13/14; 69–99%) |
| Counsel-argument traps never shown as SUPPORTED | **10/10** | 9/10 | **4/4** | 4/4 |
| Quotes shown that were verified against the paragraph | **100%** (R1) | n/a | **100%** (R1) | n/a |

"Baseline" is the same model asked directly, without retrieval, the blackboard or the code checks.

**What the numbers say:**
- **Same model, different system.** Asked directly, the model scored 57% (development) and 63% (held-out). Inside NyayaCheck it scored 93% and 81%.
- **When NyayaCheck flags a citation, it was right every time** (100% flagged precision on both sets). The baseline wrongly flagged 12 and 8 good citations.
- **Its mistakes are mostly cautious ones.** Of the 9 misses across both sets, 8 are UNCLEAR, which tells the user to read the paragraph themselves. Only one is a confident wrong answer: held-out H22 was graded SUPPORTED where PARTLY_SUPPORTED was expected.
- **The held-out set is harder** (81%), as expected for judgments the prompts were never tuned on. Its 27 items give wide intervals, so treat it as an honest check, not a precise score.
- With 1 sample instead of 3, the development set scored 95% (57/60), but one counsel trap was graded SUPPORTED. With 3 samples that answer became UNCLEAR, which is why the final system uses 3.

**About the demo video:** it was recorded on 18 Dec and shows 98%, from an earlier 1-sample run with prompt `grade-3`. After that we tested a real Supreme Court filing, fixed the two errors it exposed, and switched to 3 samples. The numbers above are the final ones.

Raw outputs: `eval/results/nyayacheck-s3.json`, `heldout-nyayacheck-s3.json`, `baseline.json`, `heldout-baseline.json`. The held-out set is described in [eval/HELDOUT.md](eval/HELDOUT.md).

**Real filings** (`eval/real-matching.json`): 58 citations from four real written submissions filed in the Supreme Court (Electoral Bonds, Sedition, Bihar SIR, Rejanish). The right judgment was found for **56/58 (97%)**, and 6 of 9 foreign or High Court citations were labelled "Outside coverage". See [eval/REAL-TESTS.md](eval/REAL-TESTS.md).

Cost and speed: about 7 seconds and 5 Groq calls for a three-citation draft when nothing is cached. Every model answer is cached, so a repeat run costs nothing.

Honesty notes: the development-set labels were checked by a human, and the held-out and real-filing labels were checked by Claude against the official reports. **None was checked by a lawyer.** The development set was used while fixing bugs, which is why the held-out set exists. Rescore: `cd server && GRADER_SAMPLES=3 npm run eval` (or `npm run eval:heldout`, `npm run eval -- --baseline`).

## NyayaCheck next to Irys

We ran the same citations through Irys (the sponsor's legal AI) on 17 Dec 2026. Full notes are in [eval/IRYS-COMPARISON.md](eval/IRYS-COMPARISON.md).

- **Irys is a strong legal reader.** With the judgments attached, it gave correct verdicts, paragraph numbers and quotes. On a real 9-citation filing it caught a point the Court had expressly left open, which NyayaCheck missed at the time. We fixed that afterwards.
- **What NyayaCheck adds for Indian law:**
  - Irys's legal database marked every Indian judgment "Outside the legal database (not checked)" and fell back to web copies, some of them unofficial. Once, it gave a wrong paragraph number from a secondary copy.
  - On the full filing it reused the paragraph numbers the filing cited, without checking them.
  - NyayaCheck reads the **official Supreme Court Reports** for every citation and **verifies each quote and paragraph number in code**. It is open source and free.

## Go-to-market

- **Free** for law students and junior advocates: paste a draft, get a report.
- **Team plan** for law firms: bulk checks of whole filings, a shared audit log of every check (who checked what, when, against which report), and firm-wide templates.
- **Pilot for tribunal registries and quasi-judicial authorities:** a pre-signing check on draft orders. This is the failure that cost the order in Gadiya.
- **Why now:** after Pooja Ramesh Singh, citing an unverified AI precedent is misconduct. Every filing now needs a check that a busy junior can run in a minute.

## Limitations

- **Supreme Court only.** High Court and foreign judgments are labelled "Outside coverage", not checked.
- **Paragraph numbers follow the Supreme Court Reports (S.C.R.).** SCC paragraph numbers can differ. SCC, AIR and SCC OnLine citations resolve by party names, because those numbers are not in the open dataset.
- **Scanned older reports:** OCR errors are kept so quotes stay verbatim. Some scans merge many paragraphs into one (e.g. Rajesh Sharma, 2017), and some 1950s reports put the reporter's margin text inside sentences, which can make a result UNCLEAR.
- **It checks what the judgment says, not whether it is still good law.** An overruled judgment can be SUPPORTED.
- The free Groq tier allows 100 grader calls a day, so the public demo may be slow or busy.

## Next steps

High Court coverage, statute-section checking, good-law (overruled/distinguished) signals, Tamil and Hindi drafts, and a firm audit log.

## Run it yourself

Requires Node 22+ and a free Groq API key.

```bash
git clone <this repo> && cd nyayacheck
cp .env.example .env            # put your GROQ_API_KEY in .env
cd server && npm install
npm run corpus:metadata         # public dataset metadata, no AWS account needed
npm run corpus:index            # builds data/corpus.db (38,429 judgments)
npm run dev                     # API on http://localhost:8787
```

In a second terminal:

```bash
cd web && npm install && npm run dev   # app on http://localhost:5173
```

Tests: `cd server && npm test`. Check a file from the command line: `npm run check -- path/to/draft.pdf`. Deployment notes: [docs/DEPLOY.md](docs/DEPLOY.md).

## Credits and licence

- **Data:** [Indian Supreme Court Judgments](https://github.com/vanga/indian-supreme-court-judgments) open dataset on AWS, **CC-BY-4.0**, managed by Dattam Labs. Judgment text and S.C.R. paragraph numbers come from it.
- **Blackboard:** [irys-stateful-swarms](https://github.com/dl1683/irys-stateful-swarms) and `@iqidis/blackboard-mcp` by Iqidis, MIT.
- **Models:** `openai/gpt-oss-120b` and `openai/gpt-oss-20b` via Groq.
- **Code:** MIT licence, see [LICENSE](LICENSE).

**Disclaimer:** NyayaCheck is a research aid, not legal advice. Always read the judgment yourself.
