// Citation formats and name problems seen in real Supreme Court filings (eval/REAL-TESTS.md).
// Every snippet is real text from those public filings; the expected judgments are real corpus entries.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { DB_PATH } from '../src/corpus/config.js'
import { openDb } from '../src/corpus/db.js'
import { prepareText } from '../src/extract/clean.js'
import { findMentions } from '../src/extract/mentions.js'
import { canonWords, partySimilarity, resolve } from '../src/resolve/resolve.js'

test('old S.C.R. formats are recognised as citations, not swallowed into the name', () => {
  for (const [text, cite] of [
    ['Romesh Thappar v. State of Madras, 1950 SCR 594 and', '1950 SCR 594'],
    ['Satyanarayan Singh v. High Court of Allahabad (1985 SCR (2) 122)', '1985 SCR (2) 122'],
    ['Kedar Nath Singh vs State of Bihar [1962 Suppl (2) SCR 769]', '1962 Suppl (2) SCR 769'],
    ['Chandra Mohan v. State of U. P., (1967) 1 SCR 77', '(1967) 1 SCR 77'],
    ['Dheeraj Mor v. High Court of Delhi (2020 7 SCC 401)', '(2020 7 SCC 401'],
  ]) {
    const [m] = findMentions(text)
    assert.ok(m.citations.some(c => c.includes(cite.replace(/^\(/, ''))), `${text} -> ${JSON.stringify(m.citations)}`)
    assert.ok(!/\d/.test(m.name!), `name should not contain the citation: ${m.name}`)
  }
})

test('list numbers, commas and earlier citations do not leak into a name', () => {
  const names = (t: string) => findMentions(t).map(m => m.name)
  assert.ok(names('19 47.1 Lakshmi Chandra Sen and Others v AKM Hassan Uzzaman (5 judges 4:1) (1985) 4 SCC 689').includes('Lakshmi Chandra Sen and Others v AKM Hassan Uzzaman'))
  assert.ok(names('Article 329(b). 47.2 Inderjit Barua v ECI (1985) 4 SCC 722').includes('Inderjit Barua v ECI'))
  assert.ok(names('(1960) 2 SCR 646] , Jyoti Pershad v. Administrator for Union Territory of Delhi [AIR 1961 SC 1602').includes('Jyoti Pershad v. Administrator for Union Territory of Delhi'))
  assert.ok(names('200. In D.C.M. v. Paramjit Singh, (1990) 4 SCC 723').includes('D.C.M. v. Paramjit Singh'))
  // A name broken across PDF lines stays one name.
  assert.ok(names('in Vinod\nDua v. Union of India, 2021 SCC OnLine SC 414').includes('Vinod Dua v. Union of India'))
})

test('a short name right before a citation, and (supra) references, are linked', () => {
  const ms = findMentions('Mohinder Singh Gill (1978) 1 SCC 405 (5 judges). Later, Mohinder Singh Gill (supra) was followed.')
  assert.equal(ms[0].name, 'Mohinder Singh Gill')
  assert.equal(ms.at(-1)!.linked, '(1978) 1 SCC 405')
})

test('abbreviations, initials and dataset typos compare as the same party', () => {
  assert.deepEqual(canonWords('n p ponnuswami'), ['np', 'ponnuswami'])
  assert.ok(canonWords('state of u p').join(' ').includes('uttar pradesh') || canonWords('u p').join(' ') === 'uttar pradesh')
  assert.ok(partySimilarity('kasturi lal lakshmi reddy', 'kastori lal lakshmi reddy') > 0.9)       // dataset typo
  assert.ok(partySimilarity('cce', 'commissioner of central excise') > 0.9)
  assert.equal(partySimilarity('lalita kumari', 'lalita kumar'), 0.5)                               // still whole words
  assert.equal(prepareText('Kesavananda Bharati v. State o f Kerala'), 'Kesavananda Bharati v. State of Kerala')
})

test('real filing citations resolve to the right judgment', { skip: !existsSync(DB_PATH) && 'no corpus index' }, () => {
  const db = openDb()
  const path = (t: string) => { const r = resolve(db, findMentions(t)[0]); return r.status === 'FOUND' ? r.path : r.status }
  assert.equal(path('Rameshwar Dayal v. State of Punjab (1961 SCR 876)'), '1961_2_874_890')            // pinpoint page inside the report
  assert.equal(path('Kedar Nath Singh vs State of Bihar [1962 Suppl (2) SCR 769]'), 'S_1962_2_769_812')
  assert.equal(path('Kasturi Lal Lakshmi Reddy v. State of J&K [(1980) 4 SCC 1]'), '1980_3_1338_1369')
  assert.equal(path('CCE v. Ratan Melting & Wire Industries, (2005) 3 SCC 57'), '2005_2_329_331')
  assert.equal(path('Inderjit Barua v ECI (1985) 4 SCC 722'), 'S_1985_3_225_241')                     // "INDRAJIT BARIJA … COMMLSSION"
  assert.equal(path('Dheeraj Mor v. High Court of Delhi (2020 7 SCC 401)'), '2020_2_161_245')          // the year picks one of two
  assert.notEqual(path('Bates v. Little Rock, 361 U.S. 516'), '1961_2_874_890')
})
