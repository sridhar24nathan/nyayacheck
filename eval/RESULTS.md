# Evaluation results (development run, 16 December 2026)

**Read this first.** These numbers are from the same 60 gold pairs I used to find and fix bugs today, so they are *development* numbers, not a clean test. The fixes were general (described below) and none was written for one specific item. All 60 gold labels have now been checked by a human (17 Dec 2026, with no changes requested). A fresh, held-out set is needed before these numbers go in the README as final.

Setup: grader `openai/gpt-oss-120b`, paragraph reader `openai/gpt-oss-20b`, **1 sample** (R3 off; 3 samples are for the final run). Groq free tier.

## NyayaCheck

| Measure | Result (95% Wilson interval) |
|---|---|
| Accuracy (label in the accepted set) | **97%** (58/60; 89–99%) |
| Flagged precision (NOT_SUPPORTED + CONTRADICTED + NOT_FOUND) | **100%** (33/33; 90–100%) |
| Flagged recall | **94%** (33/35; 81–98%) |
| Counsel-argument traps never shown as SUPPORTED | 10/10 |
| Quotes shown that were verified against the paragraph | 100% (by design: R1 never shows an unverified quote) |
| Model quotes exact as given | 76% (38/50; 63–86%); the other 12 were matched allowing for OCR spacing or "…" joins |

| Category | Correct |
|---|---|
| SUPPORTED | 20/20 |
| NOT_SUPPORTED | 14/15 |
| Counsel-argument traps | 9/10 (10/10 not SUPPORTED) |
| PARTLY_SUPPORTED | 5/5 |
| NOT_FOUND | 10/10 |

The two misses, both PARTLY_SUPPORTED where gold says NOT_SUPPORTED:
- **G31** "the Supreme Court declared access to the internet a fundamental right" (Anuradha Bhasin). The Court protected speech and trade *over* the internet but declined to decide whether access is a fundamental right (para 28). A reviewer could argue PARTLY.
- **G42** "a daughter becomes a coparcener because of the amendment, not because of her birth" (Vineeta Sharma). The model saw part of it as true. It is the amicus's argument the Court rejected (para 129(iii)).

Cost and speed: about 7 seconds and 5 Groq calls (~9,500 tokens) for a three-citation draft when nothing is cached. On the free tier the money cost is 0; the limit is 100 requests a day per model and 8,000 tokens a minute.

## The NOT_FOUND items

No citation in the gold set is invented by us. The 10 NOT_FOUND items are:
- **7 citations that courts have confirmed do not exist:** 3 from the Supreme Court's own list in Pooja Ramesh Singh (2026 INSC 668, para 15), and 4 AI-generated citations in a Vijayawada trial-court order, listed by the Andhra Pradesh High Court in Gummadi Usha Rani v. Sure Mallikarjuna Rao (CRP 2487 of 2025, paras 9, 13 and 35). One is copied with the garbled year the order prints ("1071 (2) SCC 68").
- **3 real High Court judgments** cited in that same order. They exist, but NyayaCheck covers only the Supreme Court, so the correct answer is NOT_FOUND.

## How the numbers changed (16 December)

| Run | Accuracy | What was fixed before it |
|---|---|---|
| 1 | 73% (44/60) | (first run) |
| 2 | 78% (47/60) | The claim for a citation was sometimes copied from a *neighbouring* sentence (11 of 60). It now must come from the citation's own paragraph of the draft, and a case name no longer runs back across a blank line. |
| 3 | 93% (56/60) | R1 rejected real quotes that the model had joined with "…" or written without the judgment's OCR spacing ("66Aofthe"). Each piece is now checked separately and matched on letters and digits; negations must match exactly. The paragraph id is read even when the model repeats the whole header. The small model's "counsel's argument" tag is dropped when the paragraph opens in the Court's voice. |
| 4 | 97% (58/60) | "we direct / we hold / we declare" anywhere in a paragraph also counts as the Court's voice (Pooja Ramesh Singh para 9 was tagged as counsel). |

Note: in this run R2 (the server's counsel rule) changed no answer. The grader itself refused to treat counsel's paragraphs as support, partly because it sees each paragraph's role. R2 is the safety net, not the main mechanism.

## Baseline: the same model with no judgment text

Same grading model (`openai/gpt-oss-120b`), asked directly whether the cited judgment supports the claim, from its own knowledge. Run on 17 December 2026.

| Measure | NyayaCheck | Baseline |
|---|---|---|
| Accuracy | **97%** (58/60; 89–99%) | 57% (34/60; 44–68%) |
| Flagged precision | **100%** (33/33; 90–100%) | 71% (30/42; 56–83%) |
| Flagged recall | **94%** (33/35; 81–98%) | 86% (30/35; 71–94%) |
| Counsel traps never SUPPORTED | 10/10 | 9/10 |
| SUPPORTED correct | 20/20 | 10/20 |
| NOT_SUPPORTED correct | 14/15 | 9/15 |
| Counsel traps correct | 9/10 | 9/10 |
| PARTLY_SUPPORTED correct | 5/5 | 2/5 |
| NOT_FOUND correct | **10/10** | **4/10** |

What this shows:
- **The baseline invents what fake cases say.** Of the 7 citations that courts have confirmed do not exist, it treated 5 as real judgments and graded them. Two it called SUPPORTED: ICICI Bank v. Urban Infrastructure, (2019) 16 SCC 528 (found non-existent by the Supreme Court in Pooja Ramesh Singh, para 15), and Lakshmi Devi v. K. Prabha, (2006) 5 SCC 551 (an AI-generated citation in a trial-court order, found non-existent by the Andhra Pradesh High Court). For the second it wrote "The Supreme Court in Lakshmi Devi v. K. Prabha held that a commissioner's report cannot be set aside merely on an allegation of collusion". This is exactly the failure the 2026 rulings describe. NyayaCheck looks citations up in the corpus and never grades a case it cannot find.
- **It cannot know recent judgments.** It called all 11 items citing the real 2026 rulings (Pooja Ramesh Singh, Vijay Ghanshyam Gadiya) NOT_FOUND. NyayaCheck reads them from the corpus.
- **It misremembers holdings.** It said Arnesh Kumar does not tell States to instruct police against automatic arrest (para 14 does), and that Lalita Kumari does not list categories for preliminary inquiry (para 111(vi) does).
- Counsel traps are the one category where both do about the same (9/10). The baseline gets them right from general knowledge of these famous cases. NyayaCheck's advantage is that its answer points to the paragraph, so a lawyer can check it.

One baseline answer (G22) was unusable: the model returned invalid output even after retries, and it is counted as UNCLEAR.

Raw results: `eval/results/baseline.json`, `eval/results/nyayacheck-s1.json` (and `nyayacheck-s1-before-fix.json` for run 2).
