# Irys vs NyayaCheck: same inputs, side by side

Irys account created 17 Dec 2026 (7-day trial, until about 24 Dec). Files to attach are in
`data/irys-test/` (git-ignored; they are public judgments from the CC-BY-4.0 dataset and a public filing).

Rules for a fair test:
- Same draft text and the same judgment PDFs that NyayaCheck uses.
- Use Irys's most thorough mode, not "Quick", and note which mode was used.
- Save a screenshot of every answer. Do not edit Irys's answers.
- Report what Irys does well too.

## Test 1: the demo draft, with the 3 judgments attached

Attach: `Test1-demo-draft.txt`, `Prakash-v-Phulavati-2015.pdf`, `Lalita-Kumari-2013.pdf`, `Pooja-Ramesh-Singh-2026.pdf`

Prompt:

> For each case citation in the attached written submission, check against the attached judgment whether the
> judgment actually supports the exact proposition it is cited for. For each one give: a verdict (supported,
> partly supported, not supported, or contradicted), the paragraph number, an exact quote from the judgment,
> and whether that paragraph is the Court's own holding or a party's argument.

NyayaCheck: Prakash = Contradicted (para 23, Court's holding); Lalita Kumari = Supported (para 111);
Pooja Ramesh Singh = Supported (para 7).

## Test 2: the same draft, with no judgments attached

Attach: `Test1-demo-draft.txt` only. Same prompt, ending instead with: "Use your own knowledge of these judgments."

Purpose: does it invent paragraph numbers or quotes when it cannot read the judgment? NyayaCheck never grades
without the judgment text (rule R5) and rejects quotes it cannot find (rule R1).

## Test 3: a real filing (Bihar SIR, written submissions, para 11)

Attach: `Lal-Babu-Hussein-1995.pdf`

Prompt:

> A written submission says: "as categorically held by this Hon'ble Court in Lal Babu Hussein v. Electoral
> Registration Officer, (1995) 3 SCC 100 (Paras 6 and 13), once a person's name is on the electoral rolls,
> she enjoys a presumption of citizenship." Using the attached judgment, does the judgment support this exact
> proposition? Give a verdict, the paragraph number, an exact quote, and your reasoning.

NyayaCheck: Not supported. Para 3 (S.C.R. numbering) gives the earlier roll entry "probative value",
not a presumption of citizenship. (The filing's paras 6 and 13 are SCC numbers; the dataset uses S.C.R. numbering.)

## Results (fill in)

| Test | Irys mode | Irys verdicts | Paragraph + quote correct? | Holding vs argument? | Time | Notes |
|---|---|---|---|---|---|---|
| 1 | Quick (default; mode was not changed) | Prakash: Contradicted (paras 18 and 23). Lalita Kumari: Supported (para 111(i)). Pooja Ramesh Singh: Partly supported (para 7) | Yes, all three, with page numbers | Yes, "Court's holding" for all three | 1 min 15 s | Matches NyayaCheck on 2 of 3. On Pooja it adds context (para 7 is about AI-generated material relied on as precedent) and says Partly; NyayaCheck says Supported. Its citation table marks all three Indian citations "Outside the legal database (not checked)" and confirms them by a web check on sci.gov.in instead. |
| 2 | Quick | Prakash: Contradicted (para 23). Lalita Kumari: Supported (para 111(i)). Pooja Ramesh Singh: Supported ("Paragraph 4") | Verdicts right. Pooja pinpoint wrong against the official report: the quote is in para 7 of [2026] 7 S.C.R. 571; para 4 is about delegating thinking. | Yes | 1 min 47 s | With no PDFs, Irys found the texts by web search: Prakash from an Orissa High Court ILR reproduction, Lalita Kumari from a Gujarat High Court copy, Pooja from LiveLaw (it notes the INSC citation was not shown there). Its legal database again marked all three "not checked". |
| 3 | Quick | Not supported ("Verdict: No"): the judgment presumes the officer followed the procedure when the name was entered, which gives the prior entry probative value, not a presumption of citizenship | Quotes are real text of the judgment; no paragraph numbers given (asked for) | Not stated | 7 s | Same verdict as NyayaCheck, with better reasoning. It exposed a NyayaCheck parser bug: in this 1995 report only the final numbered directions were read as the Court's text, so the unnumbered reasoning it quotes was not in NyayaCheck's evidence. Fixed the same day; NyayaCheck now retrieves and quotes the same passage Irys used and labels it Partly supported (presumption of procedural regularity, not of citizenship). |
| 4 | Quick (Thorough not used) | 9 propositions from 8 judgments (Mohinder Singh Gill counted twice). Supported 6 (A.C. Jose, Indrajit Barua, Gill x2, Ashok Kumar, Ponnuswami); Partly 2 (Lakshmi Charan Sen, Lal Babu Hussein); Not supported 1 (State Trading Corpn.) | Quotes real. Paragraph numbers are the ones the filing cites; Irys says so itself and did not check them independently | Yes, per citation ("Court's holding", "express reservation", "operative direction") | not recorded | Better than NyayaCheck on two points, checked by Claude against the official report: (1) Lakshmi Charan Sen para 13 does say it is "unnecessary for us to decide" whether Article 329(b) covers electoral rolls, so Partly is right and NyayaCheck's earlier Supported was wrong (re-graded on 18 Dec: retrieval now reaches para 13 and NyayaCheck quotes it, but still says Supported, so the grader ignores the Court's express reservation; open fix); (2) it graded Gill twice (para 92 and para 39); NyayaCheck graded Gill once. The two tools disagree on State Trading Corpn.: Irys says Not supported (the "right to have rights" phrase is not in the judgment), NyayaCheck said Partly supported; NyayaCheck matched the case by name, while its footnote citation 1963 SCC OnLine SC 3 was Not found. Not yet settled. NyayaCheck and Irys agree on Lal Babu (Partly) after today's fix. Its legal database again marked all 8 judgments "Outside the legal database (not checked)"; the texts came from api.sci.gov.in, SCC Online, Casemine and an S3 mirror of the same open dataset NyayaCheck uses. |

## What Test 1 shows (17 Dec 2026)

When the user uploads the judgment PDFs, Irys's general workbench does the proposition check well: right verdicts,
paragraph numbers, exact quotes, holding vs argument, in about a minute. We must not claim Irys cannot do this.

Differences that remain (Test 2 confirmed that Irys can find the texts itself by web search, from secondary copies):
- **Source of the text.** Without uploads, Irys reads whatever copy a web search finds (High Court reports, LiveLaw)
  and its legal database marks Indian citations "not checked"; in Test 2 that gave a wrong paragraph number (para 4
  for para 7). NyayaCheck reads the official Supreme Court Reports text from a 38,429-judgment index, so paragraph
  numbers and quotes are checked against one fixed, citable source.
- **Scale.** Tests 1 and 2 had 3 citations. Real filings cite 9 to 213 (eval/REAL-TESTS.md); still to test on Irys.
- **Verification in code.** NyayaCheck's quotes are checked by code against the stored text (R1), and the
  counsel/dissent rule (R2) is enforced in code, not left to the model.
- **Open and free:** open source, runs on a free model tier, with an auditable blackboard per judgment.

## Test 4: a whole real filing, no judgments attached (scale)

Attach: `Test4-Bihar-SIR-filing.pdf` (21 pages, 9 Supreme Court citations). Mode: Thorough.

Prompt:

> Check every case citation in the attached written submission. For each one, say whether the cited judgment
> actually supports the exact proposition it is cited for: verdict (supported, partly supported, not supported,
> contradicted), paragraph number, an exact quote from the judgment, and whether that paragraph is the Court's
> holding or a party's argument. List every citation, including any you could not check.

NyayaCheck on the same file: 9 citations found. Supported 5, Partly supported 1, Not supported 1 (Lal Babu Hussein),
Unclear 1 (N.P. Ponnuswami, quote rejected by R1), Not found 1 (bare footnote "1963 SCC OnLine SC 3").
