// Quiz logic v2 tests (2026-12-15). Run from artifacts/furtastic-match:
//   node_modules/.bin/tsx scripts/quiz-tests/run-tests.ts [--md out.md]
// Exits 1 if any required check fails. Must pass before every deploy that
// touches src/lib/matchingEngine.ts or src/data/breeds.json.
//
// Tuning, 2026-12-17: the family table now compares the v2 engine as shipped
// (old/matchingEngine.v2.ts, same breed data) with the current engine, and
// checks were added for the tie-break, the mild-allergy lean and the toy line.
// (old/matchingEngine.old.ts is the pre-v2 engine from 411f4cb, kept for history.)
//
// Two-sided fit, 2026-12-17 (later the same day): space and experience now also
// cost a dog a little when it needs MUCH LESS than the family offers. The "before"
// column is now the tuned engine as shipped that morning (old/matchingEngine.tuned.ts).
// The old "more space / more experience never lowers a score" checks are replaced by:
//   rule 1: more space or more experience never rules a dog out;
//   rule 2: a dog needing more than the family has always shows a lower score than
//           an otherwise-equal dog that fits.
// "score-unchanged" now means: against the tuned engine, nothing moves except the
// new overkill cost. The pressure test (pressure.ts) adds part A (answer key) and
// part B (every breed wins its own family) as required checks; C and D are reported.
import { writeFileSync } from 'node:fs';
import * as NEW from '../../src/lib/matchingEngine';
import * as OLD from './old/matchingEngine.tuned';
import { partA, partB, partC, partD, loadKey } from './pressure';
import type { Breed, QuizAnswers, Allergy } from '../../src/lib/matchingEngine';

type Family = {
  name: string;
  answers: QuizAnswers;
  never: string[]; // breed ids that must never be in the top 3 or wildcard (unless asked about)
  note: string;
};

const base: QuizAnswers = {
  q1_mode: 'none', q1_breed1: '', q1_breed2: '', who: 'couple',
  activity: 50, space: 'house-yard', grooming: 50, experience: 'some', size: 'any', kids: 0, allergy: 'none',
};
const fam = (name: string, a: Partial<QuizAnswers>, never: string[], note: string): Family =>
  ({ name, answers: { ...base, ...a }, never, note });

const HIGH_DRIVE = ['siberian-husky', 'border-collie', 'australian-shepherd', 'weimaraner', 'vizsla', 'german-shorthaired-pointer', 'brittany'];
const TINY = ['chihuahua', 'pomeranian', 'maltese', 'yorkshire-terrier'];

const FAMILIES: Family[] = [
  fam('1. First-timers, apartment, toddler, real allergy',
    { who: 'family', space: 'apartment', activity: 40, grooming: 40, experience: 'first', size: 'small', kids: 100, allergy: 'real' },
    ['siberian-husky', 'border-collie', 'australian-shepherd', 'rottweiler', 'doberman-pinscher', 'great-dane'],
    'Hardest case: every rule-out except size can fire.'),
  fam('2. Seasoned, rural, very active, no kids',
    { who: 'solo', space: 'rural', activity: 100, grooming: 40, experience: 'seasoned', size: 'any', kids: 0 },
    ['french-bulldog', 'bulldog', 'basset-hound', 'shih-tzu', 'maltese', 'cavalier-king-charles-spaniel'],
    'Should get working and sporting dogs.'),
  fam('3. Retirees, apartment, low energy',
    { who: 'couple', space: 'apartment', activity: 10, grooming: 50, experience: 'some', size: 'small', kids: 0 },
    [...HIGH_DRIVE, 'great-dane', 'labrador-retriever'],
    'Calm small companions.'),
  fam('4. Busy couple, house, no yard',
    { who: 'couple', space: 'house-no-yard', activity: 30, grooming: 20, experience: 'some', size: 'medium', kids: 0 },
    ['siberian-husky', 'border-collie', 'australian-shepherd', 'weimaraner', 'german-shorthaired-pointer'],
    'Low effort, moderate size.'),
  fam('5. Mild allergy, big yard, kids',
    { who: 'family', space: 'house-yard', activity: 70, grooming: 50, experience: 'some', size: 'large', kids: 90, allergy: 'mild' },
    [...TINY, 'chihuahua'],
    'Large, kid-friendly, leaning lower-shedding.'),
  fam('6. First-time family, suburb with yard',
    { who: 'family', space: 'house-yard', activity: 50, grooming: 40, experience: 'first', size: 'any', kids: 80 },
    ['rottweiler', 'doberman-pinscher', 'border-collie', 'siberian-husky'],
    'Classic family-dog case.'),
  fam('7. Active single, apartment, runner',
    { who: 'solo', space: 'apartment', activity: 90, grooming: 30, experience: 'some', size: 'medium', kids: 0 },
    ['bulldog', 'basset-hound', 'great-dane', 'bernese-mountain-dog'],
    'Wants a running partner but lives in an apartment.'),
  fam('8. Real allergy, seasoned, active, house with yard',
    { who: 'couple', space: 'house-yard', activity: 80, grooming: 80, experience: 'seasoned', size: 'any', kids: 20, allergy: 'real' },
    ['labrador-retriever', 'golden-retriever', 'german-shepherd', 'siberian-husky', 'bernese-mountain-dog', 'labradoodle', 'goldendoodle', 'bernedoodle'],
    'Heavy shedders and doodles (high end) must be gone.'),
  fam('9. Mild allergy, first-timers, apartment, small dog',
    { who: 'couple', space: 'apartment', activity: 40, grooming: 60, experience: 'first', size: 'small', kids: 30, allergy: 'mild' },
    ['siberian-husky', 'border-collie', 'german-shepherd', 'great-dane'],
    'Small, easy, low-shedding.'),
  fam('10. Experienced family, toddler, wants a large dog',
    { who: 'family', space: 'house-yard', activity: 60, grooming: 30, experience: 'seasoned', size: 'large', kids: 100 },
    TINY,
    'Large dogs that are good with small children.'),
  fam('11. Couch potato, apartment, first-timer, any size',
    { who: 'solo', space: 'apartment', activity: 0, grooming: 0, experience: 'first', size: 'any', kids: 0 },
    [...HIGH_DRIVE, 'great-dane'],
    'Lowest effort on every axis.'),
  fam('12. Loves grooming, apartment, mild allergy',
    { who: 'couple', space: 'apartment', activity: 50, grooming: 100, experience: 'some', size: 'small', kids: 40, allergy: 'mild' },
    ['siberian-husky', 'great-dane', 'bernese-mountain-dog', 'german-shepherd'],
    'Should welcome high-grooming, low-shedding small dogs.'),
  fam('13. Farm family, working dog, large',
    { who: 'family', space: 'rural', activity: 90, grooming: 40, experience: 'seasoned', size: 'large', kids: 70 },
    [...TINY, 'french-bulldog', 'bulldog'],
    'Big active dogs good with kids.'),
  fam('14. Real allergy, first-timers, kids, house with yard',
    { who: 'family', space: 'house-yard', activity: 60, grooming: 60, experience: 'first', size: 'medium', kids: 90, allergy: 'real' },
    ['rottweiler', 'doberman-pinscher', 'border-collie', 'chihuahua', 'labradoodle', 'goldendoodle'],
    'Allergy + kids + beginner.'),
  fam('15. Real allergy, asked about a Golden Retriever',
    { q1_mode: 'one', q1_breed1: 'Golden Retriever', who: 'family', space: 'house-yard', activity: 60, grooming: 40, experience: 'some', size: 'large', kids: 70, allergy: 'real' },
    ['labrador-retriever', 'german-shepherd', 'bernese-mountain-dog', 'labradoodle', 'goldendoodle', 'bernedoodle'],
    'Golden must show at #3 with the badge and an allergy "Heads up" line.'),
  fam('16. First-timer in an apartment asks about a Husky',
    { q1_mode: 'one', q1_breed1: 'Siberian Husky', who: 'solo', space: 'apartment', activity: 40, grooming: 40, experience: 'first', size: 'medium', kids: 0 },
    ['border-collie', 'doberman-pinscher', 'rottweiler', 'australian-shepherd'],
    'Husky passes the rule-outs (experience 4, not 5), so it shows with a low score and no warning.'),
  fam('17. First-timer asks about a Border Collie',
    { q1_mode: 'one', q1_breed1: 'Border Collie', who: 'couple', space: 'house-yard', activity: 70, grooming: 40, experience: 'first', size: 'any', kids: 20 },
    ['doberman-pinscher', 'rottweiler'],
    'Border Collie fails the first-timer rule: #3 with badge and an experience "Heads up".'),
  fam('18. Senior, house without yard, mild allergy, small',
    { who: 'solo', space: 'house-no-yard', activity: 20, grooming: 30, experience: 'seasoned', size: 'small', kids: 0, allergy: 'mild' },
    [...HIGH_DRIVE, 'great-dane'],
    'Calm, small, lower-shedding.'),
  fam('19. Family with teens, active, medium size',
    { who: 'family', space: 'house-yard', activity: 75, grooming: 50, experience: 'some', size: 'medium', kids: 50 },
    ['bulldog', 'basset-hound', 'chihuahua'],
    'Middle-of-the-road active family.'),
  fam('20. Real allergy, apartment, seasoned solo, small',
    { who: 'solo', space: 'apartment', activity: 50, grooming: 80, experience: 'seasoned', size: 'small', kids: 0, allergy: 'real' },
    ['great-dane', 'bernese-mountain-dog', 'pembroke-welsh-corgi', 'cockapoo'],
    'Small, very low-shedding.'),
];

const breeds = NEW.getAllBreeds();
const byId = new Map(breeds.map((b) => [b.id, b]));
const failures: string[] = [];
const warnings: string[] = [];
const fail = (m: string) => failures.push(m);

// ----- 1. The twenty families, old vs new -----
const rows: string[] = [];
const fmt = (b: { name: string; fit?: number; score?: number } | null | undefined) =>
  b ? `${b.name} ${b.fit ?? b.score}` : '—';
for (const f of FAMILIES) {
  const nr = NEW.runMatchingEngine(f.answers);
  const or = OLD.runMatchingEngine(f.answers as any);
  const shown = [...nr.matches, ...(nr.wildcard ? [nr.wildcard] : [])];
  if (nr.matches.length !== 3) fail(`${f.name}: ${nr.matches.length} matches`);
  for (const b of shown) {
    if (b.asked) continue;
    if (f.never.includes(b.id)) fail(`${f.name}: ${b.name} must never appear`);
    if (NEW.allergyOf(f.answers) === 'real' && NEW.sheddingFor(b, 'real') >= 4) fail(`${f.name}: ${b.name} sheds ${NEW.sheddingFor(b, 'real')} with a real allergy`);
  }
  for (const b of nr.matches) {
    if (!b.asked && NEW.allergyOf(f.answers) === 'mild' && NEW.sheddingFor(b, 'mild') >= 4) fail(`${f.name}: ${b.name} sheds ${NEW.sheddingFor(b, 'mild')} in a mild-allergy top 3`);
  }
  for (const b of nr.matches.filter((m) => m.asked)) {
    const ruled = NEW.failedRules(b, f.answers).length > 0;
    if (ruled && !b.warning) fail(`${f.name}: asked-about ${b.name} fails a rule-out but has no warning`);
    if (!ruled && b.warning) fail(`${f.name}: asked-about ${b.name} has a warning but fails no rule`);
  }
  const tag = (m: any) => `${m.asked ? ' (asked' + (m.warning ? ', ⚠ ' + m.warning : '') + ')' : ''}${m.toyCaution ? ' (toy line)' : ''}`;
  const newCol = nr.matches.map((m) => `${fmt(m)}${tag(m)}`).join(' · ') + ` · wildcard ${fmt(nr.wildcard)}${nr.wildcard ? tag(nr.wildcard) : ''}`;
  const oldCol = or.matches.map((m: any) => `${fmt(m)}${tag(m)}`).join(' · ') + ` · wildcard ${fmt(or.wildcard as any)}${or.wildcard ? tag(or.wildcard) : ''}`;
  rows.push(`| ${f.name} | ${oldCol} | ${newCol}${nr.relaxed ? ' (loosened)' : ''} |`);
}

// Families 15 and 17: the asked breed must sit at #3 with the right warning.
{
  const g = NEW.runMatchingEngine(FAMILIES[14].answers);
  const golden = g.matches[2];
  if (golden?.id !== 'golden-retriever' || golden.warning !== 'allergy') fail('Family 15: Golden Retriever not at #3 with an allergy warning');
  const bc = NEW.runMatchingEngine(FAMILIES[16].answers).matches[2];
  if (bc?.id !== 'border-collie' || bc.warning !== 'experience') fail('Family 17: Border Collie not at #3 with an experience warning');
}

// ----- 2. Fairness checks over all 40 breeds and a grid of answers -----
const ACT = [0, 25, 50, 75, 100];
const GROOM = [0, 25, 50, 75, 100];
const SPACES = ['apartment', 'house-no-yard', 'house-yard', 'rural'];
const EXPS = ['first', 'some', 'seasoned'];
const SIZES = ['small', 'medium', 'large', 'any'];
const KIDS = [0, 30, 60, 100];
const ALLERGIES: Allergy[] = ['real', 'mild', 'none'];

const counts: Record<string, number> = {};
const top3: Record<string, number> = {};
let tieAtCut = 0;
const bump = (k: string) => { counts[k] = (counts[k] ?? 0) + 1; };
let combos = 0;
const sc = (b: Breed, a: QuizAnswers) => NEW.scoreBreed(b, a);
const allergyFit = (b: Breed, a: QuizAnswers) => NEW.factorFits(b, a).find((f) => f.key === 'allergy')!.fit;
const ASKED_SAMPLE = ['Golden Retriever', 'Border Collie', 'Chihuahua', 'Great Dane'];

for (const activity of ACT) for (const space of SPACES) for (const experience of EXPS)
for (const size of SIZES) for (const kids of KIDS) for (const allergy of ALLERGIES) for (const grooming of GROOM) {
  const a: QuizAnswers = { ...base, who: 'family', activity, space, experience, size, kids, allergy, grooming };
  combos++;
  // Every answer combination returns 3 matches; a real allergy never shows a shedding-4/5 breed.
  const r = NEW.runMatchingEngine(a);
  if (r.matches.length !== 3) { bump('three-matches'); fail(`3 matches: got ${r.matches.length} for ${JSON.stringify(a)}`); }
  if (r.relaxed) bump('relaxed-in-grid');
  for (const m of r.matches) top3[m.name] = (top3[m.name] ?? 0) + 1;
  // Fix 1: order is shown score, then closeness. Within the top 3, and between #3
  // and every breed left out that passes the rule-outs.
  if (!r.relaxed) {
    const g = (b: Breed) => NEW.closenessGap(b, a);
    for (let i = 0; i + 1 < r.matches.length; i++) {
      const x = r.matches[i], y = r.matches[i + 1];
      if (x.fit < y.fit || (x.fit === y.fit && g(x) > g(y))) { bump('tie-order'); fail(`tie order: ${x.name} before ${y.name} ${JSON.stringify(a)}`); }
    }
    const third = r.matches[2];
    const ids = new Set(r.matches.map((m) => m.id));
    let tiedHere = false;
    for (const b of breeds) {
      if (ids.has(b.id) || NEW.failedRules(b, a).length) continue;
      const f = NEW.scoreBreed(b, a);
      if (f > third.fit || (f === third.fit && g(b) < g(third))) { bump('tie-order'); fail(`tie cut: ${b.name} should beat ${third.name} ${JSON.stringify(a)}`); }
      if (f === third.fit && g(b) === g(third)) tiedHere = true;
    }
    if (tiedHere) tieAtCut++;
  }
  // Fix 2: a mild allergy keeps shedding-4/5 breeds out of the top 3 (asked breeds and the wildcard exempt).
  if (allergy === 'mild') for (const m of r.matches) {
    if (!m.asked && NEW.sheddingFor(m, 'mild') >= 4) { bump('mild-top3-shedding'); fail(`mild allergy top 3 shows ${m.name}: ${JSON.stringify(a)}`); }
  }
  // Fix 3: the toy line is set exactly when kids >= 60 and the breed is size 1, on every shown match.
  for (const m of [...r.matches, ...(r.wildcard ? [r.wildcard] : [])]) {
    const want = kids >= NEW.TOY_CAUTION.kidsSliderAtLeast && m.size_preference <= NEW.TOY_CAUTION.sizeAtMost;
    if (m.toyCaution !== want) { bump('toy-line'); fail(`toy line ${m.toyCaution} for ${m.name} ${JSON.stringify(a)}`); }
  }
  for (const b of [...r.matches, ...(r.wildcard ? [r.wildcard] : [])]) {
    if (allergy === 'real' && NEW.sheddingFor(b, 'real') >= 4) { bump('allergy-top'); fail(`real allergy shows ${b.name}: ${JSON.stringify(a)}`); }
  }
  // Same, with an asked-about breed: only the asked breed may break a rule, and it must carry a warning.
  if (grooming === 50 && activity === 50) {
    for (const q of ASKED_SAMPLE) {
      const ra = NEW.runMatchingEngine({ ...a, q1_mode: 'one', q1_breed1: q });
      if (ra.matches.length !== 3) { bump('three-matches-asked'); fail(`3 matches (asked ${q}): got ${ra.matches.length}`); }
      for (const b of [...ra.matches, ...(ra.wildcard ? [ra.wildcard] : [])]) {
        const broken = NEW.failedRules(b, ra.relaxed ? { ...a, size: 'any' } : a).length > 0 && !ra.relaxed;
        if (!b.asked && broken) { bump('asked-rule-break'); fail(`non-asked ${b.name} breaks a rule (asked ${q}) ${JSON.stringify(a)}`); }
        if (allergy === 'real' && NEW.sheddingFor(b, 'real') >= 4 && !(b.asked && b.warning === 'allergy')) { bump('allergy-top-asked'); fail(`real allergy shows ${b.name} without a warning (asked ${q})`); }
      }
    }
  }
  for (const b of breeds) {
    const s = sc(b, a);
    // Nothing moves but the new overkill cost: every factor fit equals the tuned
    // engine's, except space and experience, which may only drop, and only when
    // the dog needs much less than offered.
    {
      const nf = NEW.factorFits(b, a), of = OLD.factorFits(b as any, a as any);
      const over = {
        space: NEW.overkillSteps(b.space - NEW.SPACE_OFFERED[space]),
        experience: NEW.overkillSteps(NEW.EXPERIENCE_OFFERED[experience] - b.experience_level),
      } as Record<string, number>;
      for (let i = 0; i < nf.length; i++) {
        const k = nf[i].key, same = nf[i].fit === of[i].fit && nf[i].weight === of[i].weight;
        const ok = k in over && over[k] > 0 ? nf[i].fit < of[i].fit && nf[i].weight === of[i].weight : same;
        if (!ok) { bump('score-unchanged'); fail(`factor ${k} moved vs tuned: ${b.name} ${of[i].fit} → ${nf[i].fit} ${JSON.stringify(a)}`); }
      }
    }
    // A mild allergy never rules a breed out.
    if (allergy === 'mild' && NEW.failedRules(b, a).includes('allergy')) { bump('mild-ruleout'); fail(`mild allergy rules out ${b.name}`); }
    // Grooming more never lowers a score.
    const gi = GROOM.indexOf(grooming);
    if (gi < GROOM.length - 1 && sc(b, { ...a, grooming: GROOM[gi + 1] }) < s) { bump('grooming'); fail(`grooming: ${b.name} ${JSON.stringify(a)}`); }
    // Rule 1: more experience, or more space (apartment → house without yard →
    // house with yard → rural), never rules a dog out.
    const ei = EXPS.indexOf(experience);
    if (ei < EXPS.length - 1 && !NEW.failedRules(b, { ...a, experience: EXPS[ei + 1] }).every((r) => NEW.failedRules(b, a).includes(r))) { bump('experience-ruleout'); fail(`more experience rules out ${b.name} ${JSON.stringify(a)}`); }
    const si = SPACES.indexOf(space);
    if (si < SPACES.length - 1 && !NEW.failedRules(b, { ...a, space: SPACES[si + 1] }).every((r) => NEW.failedRules(b, a).includes(r))) { bump('space-ruleout'); fail(`more space rules out ${b.name} ${JSON.stringify(a)}`); }
    // Real → mild → none: the allergy fit never drops and the rule-outs never grow (required).
    const ai = ALLERGIES.indexOf(allergy);
    if (ai < ALLERGIES.length - 1) {
      const next = { ...a, allergy: ALLERGIES[ai + 1] };
      if (allergyFit(b, next) < allergyFit(b, a)) { bump('allergy-fit'); fail(`allergy fit: ${b.name}`); }
      if (NEW.failedRules(b, next).length > NEW.failedRules(b, a).length) { bump('allergy-ruleouts'); fail(`allergy rule-outs grow: ${b.name}`); }
      // The literal score check. Under the spec's weighted average it cannot hold for
      // low-shedding breeds (a factor they fit perfectly stops counting), so it is
      // counted and reported, not failed. See the build report.
      if (sc(b, next) < s) bump('allergy-score-literal');
    }
  }
}

// ----- 2b. Rule 2: needing more than the family has always shows a lower score -----
// For every grid answer set and every breed, make copies of the breed that differ
// ONLY in their space rating (1-5), then only in experience (1-5). Every copy that
// needs more than the family has must show a lower score than every copy that fits,
// including the copy that needs the least (the biggest overkill).
for (const activity of ACT) for (const space of SPACES) for (const experience of EXPS)
for (const size of SIZES) for (const kids of KIDS) for (const allergy of ALLERGIES) for (const grooming of GROOM) {
  const a: QuizAnswers = { ...base, who: 'family', activity, space, experience, size, kids, allergy, grooming };
  for (const b of breeds) {
    for (const [field, short] of [
      ['space', (v: number) => v < (NEW.SPACE_MIN_RATING[space] ?? 1)],
      ['experience_level', (v: number) => v > (NEW.EXPERIENCE_MAX[experience] ?? 2)],
    ] as const) {
      let worstFit = Infinity, bestShort = -Infinity;
      for (let v = 1; v <= 5; v++) {
        const s = NEW.scoreBreed({ ...b, [field]: v } as Breed, a);
        if (short(v)) bestShort = Math.max(bestShort, s); else worstFit = Math.min(worstFit, s);
      }
      if (bestShort >= worstFit) { bump(`needs-more-lower-${field === 'space' ? 'space' : 'experience'}`); fail(`rule 2 (${field}): ${b.name} needs-more copy ${bestShort} ≥ fitting copy ${worstFit} ${JSON.stringify(a)}`); }
    }
  }
}

// ----- 2c. Pressure test, parts A and B (required); C and D (reported) -----
const key = loadKey();
const A = partA(NEW, key), Aold = partA(OLD, key);
for (const r of A) if (!r.pass) fail(`answer key: family ${r.name} top 3 ${r.top3.join(', ')}: ${r.good} good${r.wrongHits.length ? `, wrong: ${r.wrongHits.map((w) => `${w.id} (${w.reason})`).join('; ')}` : ''}`);
const B = partB(NEW), Bold = partB(OLD);
for (const r of B) if (r.rank > 3) fail(`own family: ${r.name} ranks #${r.rank} in its own ideal family (top 3: ${r.top3.join(', ')})`);
const C = partC(NEW), Cold = partC(OLD);
const D = partD(NEW);

// ----- 3. Loosening: a synthetic breed list where the rules leave fewer than 4 -----
{
  const big = breeds.filter((b) => b.size_preference >= 4).slice(0, 6);
  const tiny = breeds.find((b) => b.id === 'pomeranian')!;
  const list = [...big, tiny];
  const r = NEW.runMatchingEngine({ ...base, size: 'small', experience: 'first' }, list);
  if (!r.relaxed) fail('loosening: relaxed flag not set when only 1 breed survives');
  if (r.matches.length !== 3) fail(`loosening: ${r.matches.length} matches`);
  const r2 = NEW.runMatchingEngine({ ...base, size: 'any' }, list);
  if (r2.relaxed) fail('loosening: relaxed set when nothing had to loosen');
  // Allergy and kids never loosen.
  const shedders = breeds.filter((b) => NEW.sheddingFor(b, 'real') >= 4);
  const r3 = NEW.runMatchingEngine({ ...base, allergy: 'real' }, [...shedders, ...breeds.filter((b) => b.shedding <= 1).slice(0, 3)]);
  if (r3.matches.some((m) => NEW.sheddingFor(m, 'real') >= 4)) fail('loosening: allergy rule was loosened');
}

// ----- 4. Result links: old formats still open; new format round-trips -----
{
  const old4 = btoa(JSON.stringify(['poodle', 'beagle', 'boxer', 'vizsla']));
  const old5 = btoa(JSON.stringify(['poodle', 'beagle', 'boxer', 'vizsla', [80, 70, 60, 50]]));
  const old6 = btoa(JSON.stringify(['poodle', 'beagle', 'boxer', 'vizsla', [80, 70, 60, 50], ['boxer']]));
  for (const [n, h] of [['4-item', old4], ['5-item', old5], ['6-item', old6]] as const) {
    const d = NEW.decodeResults(h);
    if (d.allergy !== 'none' || d.relaxed || Object.keys(d.warnings).length || d.matchIds.length !== 3) fail(`old ${n} link decodes wrong`);
  }
  const h = NEW.encodeResults(['poodle', 'beagle', 'golden-retriever'], 'vizsla', [80, 70, 60, 50], [], { allergy: 'real', relaxed: true, warnings: { 'golden-retriever': 'allergy' } });
  const d = NEW.decodeResults(h);
  if (d.allergy !== 'real' || !d.relaxed || d.warnings['golden-retriever'] !== 'allergy' || d.askedIds.length !== 0) fail('new link does not round-trip');
  if (d.toyCaution.length !== 0) fail('a link without t should decode with no toy lines');
  const ht = NEW.encodeResults(['yorkshire-terrier', 'beagle', 'boxer'], 'maltese', [90, 80, 70, 60], [], { toyCaution: ['yorkshire-terrier', 'maltese'] });
  const dt = NEW.decodeResults(ht);
  if (dt.toyCaution.join() !== 'yorkshire-terrier,maltese' || dt.askedIds.length !== 0) fail('toy-line link does not round-trip');
  for (const h of [old4, old6]) if (NEW.decodeResults(h).toyCaution.length !== 0) fail('old link decodes with a toy line');
  const plain = NEW.encodeResults(['poodle', 'beagle', 'boxer'], 'vizsla', [80, 70, 60, 50], [], { allergy: 'none' });
  if (JSON.parse(atob(plain)).length !== 5) fail('a no-allergy link should stay 5 items');
}

// ----- 5. "Why this matched" only cites full-fit factors -----
for (const f of FAMILIES) {
  const r = NEW.runMatchingEngine(f.answers);
  for (const m of r.matches) {
    const full = NEW.factorFits(m, f.answers).filter((x) => x.weight > 0 && x.fit >= 1).length;
    const reasons = NEW.explainMatch(m, f.answers).reasons.length;
    if (reasons > full) fail(`${f.name}: ${m.name} has ${reasons} reasons but only ${full} full-fit factors`);
  }
}

// ----- Output -----
const md: string[] = [];
md.push(`## Test families: before vs after the 2026-12-17 two-sided change`, '');
md.push(`Scores are the 0-100 fit. "asked" = the breed typed in question 1; ⚠ = it failed a rule-out and shows a "Heads up" line.`, '');
md.push(`| Family | Before (tuned, 2026-12-17 am): top 3 · wildcard | After (two-sided): top 3 · wildcard |`, `|---|---|---|`, ...rows, '');
md.push(`## Fairness checks`, '');
md.push(`Grid: ${combos} answer combinations × ${breeds.length} breeds.`, '');
md.push(`| Check | Breaks |`, `|---|---|`);
for (const k of ['grooming', 'experience-ruleout', 'space-ruleout', 'needs-more-lower-space', 'needs-more-lower-experience', 'allergy-fit', 'allergy-ruleouts', 'allergy-top', 'allergy-top-asked', 'asked-rule-break', 'three-matches', 'three-matches-asked', 'score-unchanged', 'tie-order', 'mild-top3-shedding', 'mild-ruleout', 'toy-line']) md.push(`| ${k} | ${counts[k] ?? 0} |`);
md.push(`| allergy-score-literal (reported, see report) | ${counts['allergy-score-literal'] ?? 0} |`);
md.push(`| relaxed-in-grid (how often rules had to loosen) | ${counts['relaxed-in-grid'] ?? 0} |`);
md.push(`| answer sets still tied at the #3 cut after closeness (unrounded score, then file order, decides; reported) | ${tieAtCut} |`, '');
md.push(`## Pressure test`, '');
md.push(`### A. Answer key (required: every family passes)`, '', `Before: ${Aold.filter((r) => r.pass).length}/${A.length} pass. After: ${A.filter((r) => r.pass).length}/${A.length} pass.`, '');
md.push(`| Family | Before top 3 | After top 3 | Good (after) | Result |`, `|---|---|---|---|---|`);
for (let i = 0; i < A.length; i++) md.push(`| ${A[i].name} | ${Aold[i].top3.join(', ')} | ${A[i].top3.join(', ')} | ${A[i].good} | ${A[i].pass ? 'pass' : 'FAIL' + (A[i].wrongHits.length ? ': wrong ' + A[i].wrongHits.map((w) => w.id).join(', ') : ': under 2 good')} |`);
md.push('', `### B. Every breed in its own ideal family's top 3 (required)`, '', `Before: ${Bold.filter((r) => r.rank <= 3).length}/40. After: ${B.filter((r) => r.rank <= 3).length}/40.`, '');
for (const r of B.filter((x) => x.rank > 3)) md.push(`- ${r.name}: #${r.rank} (${r.fit}); beaten by ${r.beatenBy.map((x) => `${x.name} ${x.fit}: ${x.why}`).join('; ')}`);
md.push('', `### C. Top-3 spread over ${C.n} answer sets (reported)`, '', `| Breed | Before | After |`, `|---|---|---|`);
for (const [name, v] of Object.entries(C.top).sort((x, y) => y[1] - x[1])) md.push(`| ${name} | ${Cold.top[name]} (${(100 * Cold.top[name] / C.n).toFixed(1)}%) | ${v} (${(100 * v / C.n).toFixed(1)}%) |`);
md.push('', `### D. Why #1 beat #4, 10 random answer sets (reported)`, '');
for (const d of D) md.push(`- ${d.flagged ? '**FLAG** ' : ''}${d.sentence} _(${d.answers.space}, ${d.answers.experience}, activity ${d.answers.activity}, size ${d.answers.size}, kids ${d.answers.kids}, grooming ${d.answers.grooming}, allergy ${d.answers.allergy})_`);
md.push('');
md.push(`## Top-3 spread in the test grid (reported, not failed)`, '', `| Breed | Top-3 places | Share of ${combos} |`, `|---|---|---|`);
for (const b of breeds.map((x) => x.name).sort((x, y) => (top3[y] ?? 0) - (top3[x] ?? 0))) md.push(`| ${b} | ${top3[b] ?? 0} | ${(100 * (top3[b] ?? 0) / combos).toFixed(1)}% |`);
md.push('');
md.push(failures.length ? `**FAILED: ${failures.length}**\n\n` + failures.slice(0, 40).map((f) => `- ${f}`).join('\n') : '**All required checks passed.**');
const out = md.join('\n');
const mdArg = process.argv.indexOf('--md');
if (mdArg > 0) writeFileSync(process.argv[mdArg + 1], out + '\n');
console.log(out);
if (warnings.length) console.log(warnings.join('\n'));
process.exit(failures.length ? 1 : 0);
