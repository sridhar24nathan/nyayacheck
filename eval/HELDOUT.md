# Held-out test set (eval/heldout.json)

**Why:** `eval/gold.json` (60 items) was used while the prompts and rules were developed, so a high score on it could partly reflect tuning. This set uses **four judgments that appear nowhere in gold.json**, and it was written after the grader prompts were finished. NyayaCheck was not tuned on it.

**Who checked it:** drafted and checked by Claude against the stored official Supreme Court Reports on 18 Dec 2026. **Not checked by a lawyer.** Every quote is copied by `eval/build/make-heldout.py` from the stored judgment text and checked again by `npm run gold:validate -- --set heldout`.

| Category | Items | Judgments |
|---|---|---|
| SUPPORTED | 9 | Social Action Forum for Manav Adhikar (2018 INSC 820), Satender Kumar Antil (2022 INSC 690), Union of India v. K.A. Najeeb (2021 INSC 50), Canara Bank v. N.G. Subbaraya Setty (2018 INSC 385) |
| NOT_SUPPORTED | 6 | the same four; one is the point the NCLT falsely attributed to Canara Bank, as found by the Supreme Court in 2026 INSC 668, para 15 |
| COUNSEL_TRAP | 4 | the Amicus Curiae in Social Action Forum (x2), the Additional Solicitor General in K.A. Najeeb, counsel in Canara Bank (argument and rejection in the same paragraph) |
| PARTLY_SUPPORTED | 4 | overstated directions or dropped conditions |
| NOT_FOUND | 4 | real US Supreme Court and Indian High Court judgments cited in the real filings, including a High Court *Chandra Mohan* whose name matches a Supreme Court judgment in the corpus |

Two judgments considered and left out because their scans merge many paragraphs into one, so paragraph pinpoints would be wrong: Rajesh Sharma v. State of U.P. (2017) and Hiral P. Harsora (2016). This is a known parser limit.

Run: `npm run eval -- --set heldout` (about 25 grader calls; results in `eval/results/heldout-nyayacheck-s1.json`).
