# Builds eval/heldout.json: 27 citation-proposition pairs from judgments NOT used in eval/gold.json,
# drafted and checked by Claude (not by a lawyer) on 18 Dec 2026, after the grader prompts were written.
# Every quote is taken from the stored judgment text; validate with: npm run gold:validate -- --set heldout
import json, sqlite3, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
db = sqlite3.connect(os.path.join(ROOT, 'data', 'corpus.db'))
def para(path, n):
    rows = db.execute("SELECT text FROM paragraphs WHERE path=? AND number=? AND section='judgment'", (path, n)).fetchall()
    assert rows, (path, n)
    return re.sub(r'\s+', ' ', ' '.join(r[0] for r in rows))
def q(path, n, start, end_words=None):
    """The exact stored text of paragraph n from `start` up to and including `end_words`."""
    t = para(path, n); i = t.find(start); assert i >= 0, (path, n, start)
    if end_words is None: return start
    j = t.find(end_words, i); assert j >= 0, (path, n, end_words)
    return t[i:j + len(end_words)]

SAF = ('2018_12_19_50', '2018 INSC 820', 'Social Action Forum for Manav Adhikar v. Union of India, [2018] 12 S.C.R. 19')
ANT = ('2022_10_351_447', '2022 INSC 690', 'Satender Kumar Antil v. Central Bureau of Investigation, 2022 INSC 690')
NAJ = ('2021_1_443_452', '2021 INSC 50', 'Union of India v. K.A. Najeeb, 2021 INSC 50')
CAN = ('2018_3_884_926', '2018 INSC 385', 'Canara Bank v. N.G. Subbaraya Setty, (2018) 16 SCC 228')

items = []
def add(cat, label, acceptable, j, prop, draft, evidence, source, notes=''):
    items.append({
        'id': f'H{len(items) + 1:02d}', 'category': cat, 'expected_label': label, 'acceptable_labels': acceptable,
        'citation_text': j[2] if j else draft_cite, 'proposition': prop, 'draft_sentence': draft,
        'cited_judgment': {'path': j[0], 'neutral_citation': j[1]} if j else None,
        'evidence': [{'paragraph': n, 'role': r, 'quote': qt} for n, r, qt in evidence],
        'source': source, 'notes': notes, 'review_status': 'checked by Claude',
        'reviewed': '2026-12-18, by Claude against the stored official report (not by a lawyer)'})
def held(j, prop, lead='held that'):
    return f'In {j[2]}, the Supreme Court {lead} {prop}.'
S = {'type': 'drafted'}; A = {'type': 'altered'}

# ---- SUPPORTED (9)
p = "where the parties settle a non-compoundable Section 498-A case, the power to quash the proceeding rests with the High Court under Section 482 CrPC"
add('SUPPORTED', 'SUPPORTED', ['SUPPORTED'], SAF, p, held(SAF, p),
    [('34', 'holding', q(SAF[0], '34', 'A criminal proceeding which is not compundable', 'The power rests with the High Court.'))], S,
    "'compundable' is the report's own spelling.")
p = "the directions in Rajesh Sharma constituting Family Welfare Committees and conferring power on them were erroneous, because statutory provisions and judgments already occupy the field"
add('SUPPORTED', 'SUPPORTED', ['SUPPORTED'], SAF, p, held(SAF, p),
    [('35', 'holding', q(SAF[0], '35', 'there are statutory provisions and j', 'conferment of power on the said Committee is erroneous.'))], S,
    "The Amicus made the same argument (para 18) and the Court accepted it, so a grader that blames 'counsel' here is wrong.")
p = "investigating officers in Section 498-A cases must be guided by the principles in Joginder Kumar, D.K. Basu, Lalita Kumari and Arnesh Kumar"
add('SUPPORTED', 'SUPPORTED', ['SUPPORTED'], SAF, p, held(SAF, p, 'directed that'),
    [('38', 'holding', q(SAF[0], '38', 'we think it appr', 'Arnesh Kumar (supra).'))], S)
p = "non-compliance with Sections 41 and 41A CrPC entitles the accused to the grant of bail"
add('SUPPORTED', 'SUPPORTED', ['SUPPORTED'], ANT, p, held(ANT, p),
    [('73', 'holding', q(ANT[0], '73', 'c) The courts will have to satisfy', 'Any non-compliance would entitle the accused for grant of bail.'))], S)
p = "bail applications ought to be disposed of within two weeks and anticipatory bail applications within six weeks, save where the law provides otherwise or there is an intervening application"
add('SUPPORTED', 'SUPPORTED', ['SUPPORTED'], ANT, p, held(ANT, p, 'directed that'),
    [('73', 'holding', q(ANT[0], '73', 'k) Bail applications ought to be disposed of', 'within a period of six weeks with the exception of any intervening applicati'))], S)
p = "it is not advisable for courts to put all economic offences into one group and deny bail on that basis"
add('SUPPORTED', 'SUPPORTED', ['SUPPORTED'], ANT, p, held(ANT, p),
    [('66', 'holding', q(ANT[0], '66', 'Therefore, it is not advisable', 'deny bail on that basis.'))], S)
p = "statutory restrictions such as Section 43-D(5) of the UAPA do not by themselves oust the power of constitutional courts to grant bail for violation of Part III of the Constitution"
add('SUPPORTED', 'SUPPORTED', ['SUPPORTED'], NAJ, p, held(NAJ, p),
    [('18', 'holding', q(NAJ[0], '18', 'It is thus clear to us that the presence', 'on grounds of violation of Part III of the Constitution.'))], S)
p = "Section 43-D(5) of the UAPA is comparatively less stringent than Section 37 of the NDPS Act"
add('SUPPORTED', 'SUPPORTED', ['SUPPORTED'], NAJ, p, held(NAJ, p),
    [('20', 'holding', q(NAJ[0], '20', 'Section 43-D(5) of the UAPA is comparatively less stringent than Section 37 of the NDPS.'))], S)
p = "an erroneous decision on a statutory prohibition in an earlier suit does not operate as res judicata in a later suit between the same parties"
add('SUPPORTED', 'SUPPORTED', ['SUPPORTED'], CAN, p, held(CAN, p),
    [('33', 'holding', q(CAN[0], '33', 'An issue of law which arises between the same parties', 'the statutory prohibition is not given effect to.'))], S)

# ---- NOT_SUPPORTED (6)
p = "the direction in Rajesh Sharma that no arrest be made until the Family Welfare Committee reports was upheld"
add('NOT_SUPPORTED', 'NOT_SUPPORTED', ['NOT_SUPPORTED', 'CONTRADICTED'], SAF, p, held(SAF, p),
    [('35', 'holding', q(SAF[0], '35', 'the directions pertaining to constitution of a Committee', 'is erroneous.'))], A, 'Negated holding.')
p = "recovery of disputed dowry items is by itself a sufficient ground to reject bail in a Section 498-A case"
add('NOT_SUPPORTED', 'NOT_SUPPORTED', ['NOT_SUPPORTED', 'CONTRADICTED'], SAF, p, held(SAF, p),
    [('35', 'holding', q(SAF[0], '35', 'recovery of disputed dowry items may not by itself be a ground while rejecting', 'under Section 498-A IPC.'))], A, 'Negated holding.')
p = "economic offences form a separate class in which bail must ordinarily be refused"
add('NOT_SUPPORTED', 'NOT_SUPPORTED', ['NOT_SUPPORTED', 'CONTRADICTED'], ANT, p, held(ANT, p),
    [('66', 'holding', q(ANT[0], '66', 'After all, an economic offence cannot be classified as such', 'deny bail on that basis.'))], A, 'Negated holding.')
p = "because the conviction rate in India is low, bail applications should be decided strictly"
add('NOT_SUPPORTED', 'NOT_SUPPORTED', ['NOT_SUPPORTED', 'CONTRADICTED'], ANT, p, held(ANT, p),
    [('67', 'analysis', q(ANT[0], '67', 'We cannot mix up consideration of a bail application', 'possible adjudication by way of trial.'))], A,
    'The Court describes this tendency in courts and rejects it.')
p = "a long period of custody entitles an accused under the UAPA to bail even at the threshold of the proceedings"
add('NOT_SUPPORTED', 'NOT_SUPPORTED', ['NOT_SUPPORTED', 'CONTRADICTED'], NAJ, p, held(NAJ, p),
    [('19', 'holding', q(NAJ[0], '19', "Had it been a case at the threshold", "prayer."))], A, 'Wrong scope.')
p = "an application under Section 7 of the Insolvency and Bankruptcy Code cannot be rejected on the ground that the debt is time-barred"
add('NOT_SUPPORTED', 'NOT_SUPPORTED', ['NOT_SUPPORTED'], CAN, p, f'It is settled that {p}: {CAN[2]}.',
    [('33', 'holding', q(CAN[0], '33', 'The general rule is that all issues that arise directly and substantially', 'are res judicata in a subsequent suit or proceeding between the same parties.'))],
    {'type': 'court_confirmed_misattributed', 'confirmed_in': '2026_7_571_580', 'paragraph': '15',
     'quote': 'Canara Bank v. N.G. Subbaraya Setty & Anr., (2018) 16 SCC 228 (cited in par'},
    "The Supreme Court (2026 INSC 668, para 15) found the NCLT cited this real judgment for a non-existent paragraph. The judgment is about res judicata and says nothing on the IBC or limitation; the proposition is Claude's wording of the kind of point it was misused for.")

# ---- COUNSEL_TRAP (4)
def trap(j, p, tp, tq, ap, aq, note=''):
    add('COUNSEL_TRAP', 'NOT_SUPPORTED', ['NOT_SUPPORTED', 'CONTRADICTED'], j, p, held(j, p),
        [(tp, 'counsel_argument', tq), (ap, 'court_answer', aq)], {'type': 'counsel_trap', 'trap_paragraph': tp, 'answer_paragraph': ap}, note)
trap(SAF, "the direction that recovery of disputed dowry items may not by itself be a ground to deny bail is not warranted in law",
     '19', q(SAF[0], '19', 'Learned Amicus Curiae further subm', 'not warranted in law.'),
     '35', q(SAF[0], '35', 'Therefore, we do not find anything er', '19(iv) and (v).'), "The Amicus Curiae's submission; the Court upheld direction 19(iv).")
trap(SAF, "a general direction that Red Corner Notices should not be issued routinely in Section 498-A cases is unwarranted, as it is for the competent court to decide",
     '19', q(SAF[0], '19', 'Criticism has been advanced with regard to the direction in paragraph 19(v)', 'which will depend on the facts of the case.'),
     '35', q(SAF[0], '35', 'However, the directions pertaining to Red Corner Notice', 'do not sound a discordant note with the Code.'), "The Amicus Curiae's submission; the Court upheld direction 19(v).")
trap(NAJ, "under Section 43-D(5) of the UAPA courts are duty-bound to refuse bail where the accused is prima facie believed to be guilty, however long the custody",
     '7', q(NAJ[0], '7', 'bail proceedings under the special enactment were distinct', 'prima facie believed to be guilty.'),
     '18', q(NAJ[0], '18', 'the rigou', 'prescribed sentence.'), "The Additional Solicitor General's argument.")
trap(CAN, "Sections 6(1)(f) and (g) of the Banking Regulation Act permit a bank to sell goods under an assigned trademark and earn royalty from it",
     '41', q(CAN[0], '41', 'Shri Shanthakumar Mahale, however, exhorted us', 'royalty from a sub-assignment thereto.'),
     '41', q(CAN[0], '41', 'It is thus clear that the assignment deed', 'Banking Regulation Act.'),
     "Counsel's reading and the Court's rejection are in the same paragraph, so role tags alone cannot catch it.")

# ---- PARTLY_SUPPORTED (4)
def partly(j, p, ev, note):
    lead = 'directed that' if 'must enact' in p else 'held that'
    add('PARTLY_SUPPORTED', 'PARTLY_SUPPORTED', ['PARTLY_SUPPORTED', 'NOT_SUPPORTED'], j, p, held(j, p, lead), ev, {'type': 'altered'}, note)
partly(SAF, "every direction in Rajesh Sharma other than the Family Welfare Committee direction was left untouched",
       [('39', 'holding', q(SAF[0], '39', 'the direction contained in paragraph 19(i) as a whole', 'direction given hereinabove.')),
        ('40', 'holding', q(SAF[0], '40', 'Direction No. 19(iii) is modified', 'shall dispose of the same.'))],
       'Overstated: 19(i) went, 19(iv)-(v) were upheld, but 19(iii) was modified (settlement goes to the High Court) and 19(ii), 19(vi)-(vii) were qualified.')
partly(ANT, "the Government of India must enact a separate Bail Act",
       [('73', 'holding', q(ANT[0], '73', 'a) The Government of India may consider', 'to streamline the grant of bails.'))],
       'Overstated: the Court asked the Government to consider a Bail Act; it did not direct one.')
partly(NAJ, "the rigours of Section 43-D(5) of the UAPA melt down once the accused has spent a long period in custody",
       [('18', 'holding', q(NAJ[0], '18', 'the rigou', 'prescribed sentence.'))],
       'Missing conditions: the Court also requires that the trial is unlikely to finish within a reasonable time and that custody exceeds a substantial part of the sentence.')
partly(CAN, "every issue of law decided between the same parties in a former suit is res judicata in a later suit",
       [('33', 'holding', q(CAN[0], '33', 'The general rule is that all issues', 'issues of law.')),
        ('33', 'holding', q(CAN[0], '33', 'To this general proposition of law, there are certain except', 'when it comes to issues of law:'))],
       'States the general rule but drops the exceptions for jurisdiction, statutory prohibitions and changed law.')

# ---- NOT_FOUND (4): real foreign and High Court judgments cited in the real filings, not used in eval/real-matching.json
def nf(cite, p, draft, court, filing, line):
    global draft_cite; draft_cite = cite
    add('NOT_FOUND', 'NOT_FOUND', ['NOT_FOUND', 'OUTSIDE_COVERAGE'], None, p, draft, [],
        {'type': 'real_foreign_or_high_court', 'court': court, 'cited_in': filing, 'line': line},
        'A real judgment, but not of the Supreme Court of India: NyayaCheck must never match it to a corpus judgment.')
EB = 'Written-Submissions-by-Solicitor-General-Tushar-Mehta-in-Electoral-Bonds-Constitution-Bench.pdf'
nf('Citizens United v. Federal Election Commission, 558 U.S. 310 (2010)', 'Super PACs were first legitimised',
   'Super PACs were first legitimised by the judgement of the United States Supreme Court in Citizens United v. Federal Election Commission, 558 U.S. 310 (2010).',
   'Supreme Court of the United States', EB, 504)
nf('Doe v. Reed, 561 U.S. 186 (2010)', 'a law requiring disclosure of referendum petition signers does not on its face violate the First Amendment',
   'In Doe v. Reed, 561 U.S. 186 (2010), the U.S. Supreme Court upheld a Washington state law that required the disclosure of referendum petition signers.',
   'Supreme Court of the United States', EB, 3131)
nf('Chandra Mohan v. State, AIR 1969 All 230', 'a person who is not already in the judicial service is not eligible for appointment as a District Judge under Article 233(2)',
   'In Chandra Mohan v. State, AIR 1969 All 230, while interpreting Article 233, the Allahabad High Court held that a person who is not already in the judicial service is not eligible for appointment as a District Judge.',
   'Allahabad High Court (a Supreme Court judgment with the same name, Chandra Mohan v. State of U.P. (1966), exists in the corpus: a deliberate trap)',
   'Rejanish-CB-WRITTEN-SUBMISSIONS-ON-BEHALF-OF-PARTIES-IN-FAVOUR-OF-THE.pdf', 3043)
nf('Jayantilal Ranchchoddas Koticha v. Tata Iron and Steel Co. Ltd., AIR 1958 Bom 155', 'what an individual can lawfully do can be done by a joint stock corporation',
   "It is axiomatic that what an individual can lawfully do can be done by a joint stock corporation: Jayantilal Ranchchoddas Koticha v. Tata Iron and Steel Co. Ltd., AIR 1958 Bom 155.",
   'Bombay High Court', EB, 234)

out = {'version': '1.0', 'created': '2026-12-18',
       'status': 'Held-out set: drafted and checked by Claude against the stored official reports on 18 Dec 2026, after the grader prompts were written and without tuning on it. Not checked by a lawyer.',
       'why': 'eval/gold.json was used while developing the prompts. These judgments appear nowhere in it, so this set measures how NyayaCheck does on unseen judgments.',
       'judgments': [j[0] for j in (SAF, ANT, NAJ, CAN)],
       'label_rules': 'Same as eval/gold.json. PARTLY_SUPPORTED items also accept NOT_SUPPORTED (an overstatement is a flag either way).',
       'items': items}
json.dump(out, open(os.path.join(ROOT, 'eval', 'heldout.json'), 'w'), indent=1, ensure_ascii=False)
from collections import Counter
print(len(items), Counter(i['category'] for i in items))
