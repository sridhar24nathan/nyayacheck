# Facts checked for the README and video (16 December 2026)

## Rulings (read in the S.C.R. text)

- **Vijay Ghanshyam Gadiya v. Union of India**, 2026 INSC 947, 2 September 2026. Penalty of Rs. 425,27,99,100 (para 2); cited case law non-existent, fake or not laying down the ratio (para 4); set aside and remanded (para 8).
  - Wording fix: it *applies* Pooja Ramesh Singh to an administrative adjudicator. It does not say the rule is "extended".
- **Pooja Ramesh Singh v. Jammu & Kashmir Bank Ltd.**, 2026 INSC 668, 2 July 2026. Zero tolerance and misconduct (para 7); Bar Council of India committee (para 9); NCLT and NCLAT orders set aside (para 18).

## Research and tools

- "Is this Citation on Point?", Apurv Verma, **AI for Law Workshop at ICML 2026** (not the main conference), PMLR 356:651-677: https://proceedings.mlr.press/v356/verma26a.html. Models caught 93–100% of wrong-case errors but 37–61% of wrong-pinpoint errors on court opinions.
- Manupatra Citation Verifier (May 2026) and Grayscope Verify: their descriptions cover checking that citations exist and are accurate. Sources: Tribune India and Bar & Bench.
- Filevine LOIS: has a passage-level citator and a proposition check (company's own claims). Sources: lawnext.com (September 2026), filevine.com.
- Irys (the sponsor) cite-check: checks existence, format accuracy and "what the text claims the case held", with three statuses (Pass / Warning / Fail). Its case-law search is described as U.S. case law; its docs say a Pass "does not mean the case supports the point it is cited for". Read 17 Dec 2026: https://www.irys.ai/docs/workbench/cite-check. So never claim Irys lacks a proposition check; our gap is Indian coverage plus paragraph-level verified quotes and holding-vs-counsel roles.
- Irys hands-on test (17 Dec 2026, eval/IRYS-COMPARISON.md): with the 3 demo judgment PDFs uploaded, Irys's
  workbench (Quick mode) gave correct verdicts, paragraph numbers and quotes, and named the Court's holding, in 1 min 15 s.
  Its legal database marked the Indian citations "Outside the legal database (not checked)"; it confirmed them by a web
  check. Never claim Irys cannot check propositions. Our claim: NyayaCheck finds Indian SC judgments itself, at
  filing scale, with code-verified quotes, open source.
