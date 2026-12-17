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
// Size, kids and popularity, 2026-12-17 (evening): the "before" column is now the
// tuned engine as shipped that morning (old/matchingEngine.tuned.ts). New checks:
// size-fit (full fit only inside the quiz's pound range, one step out is a partial
// fit and never a rule-out), kids-middling (a kids-3 breed loses points only when
// kids matter), popularity-ties (AKC popularity only reorders exact ties), and the
// pressure test (pressure.ts): part B must stay 40/40 and no answer-key family that
// passed on the morning engine may fail. "score-unchanged" now means: against the
// morning engine, nothing moves but the size factor and the kids points.
import { writeFileSync } from 'node:fs';
import * as NEW from '../../src/lib/matchingEngine';
import * as OLD from './old/matchingEngine.tuned';
import { partA, partB, partC, partD, loadKey, explainGap } from './pressure';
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
  // Fix 3: popularity only reorders exact ties. With popularity switched off, every
  // shown place must hold a breed with the same shown score, closeness and unrounded score.
  {
    const saved = { ...NEW.POPULARITY_RANK };
    for (const k of Object.keys(NEW.POPULARITY_RANK)) delete NEW.POPULARITY_RANK[k];
    const r0 = NEW.runMatchingEngine(a);
    Object.assign(NEW.POPULARITY_RANK, saved);
    const sig = (m: Breed | null) => m ? `${NEW.scoreBreed(m, a)}|${NEW.closenessGap(m, a)}|${NEW.rawScore(m, a)}` : '-';
    const s1 = [...r.matches, r.wildcard].map(sig).join(' '), s0 = [...r0.matches, r0.wildcard].map(sig).join(' ');
    if (s1 !== s0) { bump('popularity-ties'); fail(`popularity changed more than a tie: ${JSON.stringify(a)}`); }
    // ...and among exact ties it does decide: the more popular breed comes first.
    for (let i = 0; i + 1 < r.matches.length; i++) {
      const x = r.matches[i], y = r.matches[i + 1];
      if (sig(x) === sig(y) && NEW.popularityRank(x.id) > NEW.popularityRank(y.id)) { bump('popularity-ties'); fail(`exact tie not broken by popularity: ${x.name} before ${y.name}`); }
    }
  }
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
    // Nothing moves but size and the kids points: every other factor fit equals the
    // morning engine's, and the unrounded score is the weighted average less the kids points.
    {
      const nf = NEW.factorFits(b, a), of = OLD.factorFits(b as any, a as any);
      for (let i = 0; i < nf.length; i++) {
        if (nf[i].key === 'size' && size !== 'any') continue;
        if (nf[i].fit !== of[i].fit || nf[i].weight !== of[i].weight) { bump('score-unchanged'); fail(`factor ${nf[i].key} moved: ${b.name} ${of[i].fit} → ${nf[i].fit} ${JSON.stringify(a)}`); }
      }
      const tot = nf.reduce((t, f) => t + f.weight, 0);
      const want = Math.max(0, Math.min(100, (100 * nf.reduce((t, f) => t + f.weight * f.fit, 0)) / tot - NEW.kidsMiddlingPoints(b, a)));
      if (Math.abs(NEW.rawScore(b, a) - want) > 1e-9) { bump('score-unchanged'); fail(`raw score off: ${b.name} ${JSON.stringify(a)}`); }
    }
    // Fix 1, size: a full fit only inside the quiz's pound range (SIZE_RANGES). A size
    // the morning engine counted as a full fit, now one step outside, gets the edge
    // value and is never ruled out. Every other size keeps the morning engine's size
    // fit, and the size rule-outs never change.
    if (size !== 'any') {
      const steps = (r: [number, number]) => b.size_preference > r[1] ? b.size_preference - r[1] : b.size_preference < r[0] ? r[0] - b.size_preference : 0;
      const sNew = steps(NEW.SIZE_RANGES[size]), sOld = steps(OLD.SIZE_RANGES[size]);
      const sf = NEW.factorFits(b, a).find((f) => f.key === 'size')!.fit;
      const of = OLD.factorFits(b as any, a as any).find((f) => f.key === 'size')!.fit;
      const ruled = NEW.failedRules(b, a).includes('size'), ruledOld = OLD.failedRules(b as any, a as any).includes('size');
      const ok = ruled === ruledOld && (sNew === 0 ? sf === 1
        : sNew === 1 && sOld === 0 ? Math.abs(sf - (1 - NEW.PENALTIES.sizeEdge)) < 1e-12 && !ruled
        : sf === of);
      if (!ok) { bump('size-fit'); fail(`size fit ${sf} (was ${of}, ruled ${ruled}/${ruledOld}) for ${b.name} size ${b.size_preference}, picked ${size}`); }
    }
    // Fix 2, kids: a kids-3 breed loses points exactly when the slider is 60+, and
    // the kids rule-out is unchanged.
    {
      const want = kids >= NEW.KIDS_MIDDLING.sliderAtLeast && b.good_with_kids === NEW.KIDS_MIDDLING.rating ? NEW.KIDS_MIDDLING.points : 0;
      if (NEW.kidsMiddlingPoints(b, a) !== want) { bump('kids-middling'); fail(`kids points ${NEW.kidsMiddlingPoints(b, a)} for ${b.name} kids ${kids}`); }
      if (NEW.failedRules(b, a).includes('kids') !== OLD.failedRules(b as any, a as any).includes('kids')) { bump('kids-middling'); fail(`kids rule-out changed for ${b.name}`); }
    }
    // A mild allergy never rules a breed out.
    if (allergy === 'mild' && NEW.failedRules(b, a).includes('allergy')) { bump('mild-ruleout'); fail(`mild allergy rules out ${b.name}`); }
    // Grooming more never lowers a score.
    const gi = GROOM.indexOf(grooming);
    if (gi < GROOM.length - 1 && sc(b, { ...a, grooming: GROOM[gi + 1] }) < s) { bump('grooming'); fail(`grooming: ${b.name} ${JSON.stringify(a)}`); }
    // More experience never lowers a score.
    const ei = EXPS.indexOf(experience);
    if (ei < EXPS.length - 1 && sc(b, { ...a, experience: EXPS[ei + 1] }) < s) { bump('experience'); fail(`experience: ${b.name} ${JSON.stringify(a)}`); }
    // Apartment → house without yard → house with yard (→ rural) never lowers a score.
    const si = SPACES.indexOf(space);
    if (si < SPACES.length - 1 && sc(b, { ...a, space: SPACES[si + 1] }) < s) { bump('space'); fail(`space: ${b.name} ${JSON.stringify(a)}`); }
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

// ----- 2b. Mild allergy, fine kids grid (2026-12-17 evening) -----
// The grid above samples the kids slider at 0/30/60/100 only. The size edge showed a
// shedding-4 breed can reach a mild-allergy top 3 at kids values in between, so the
// mild guarantee is also checked with the kids slider in steps of 10 (13,200 sets).
for (const activity of ACT) for (const space of SPACES) for (const experience of EXPS)
for (const size of SIZES) for (let kids = 0; kids <= 100; kids += 10) for (const grooming of GROOM) {
  const a: QuizAnswers = { ...base, who: 'family', activity, space, experience, size, kids, allergy: 'mild', grooming };
  for (const m of NEW.runMatchingEngine(a).matches) {
    if (!m.asked && NEW.sheddingFor(m, 'mild') >= 4) { bump('mild-top3-shedding-fine'); fail(`mild allergy top 3 (fine grid) shows ${m.name}: ${JSON.stringify(a)}`); }
  }
}

// ----- 2c. Pressure test -----
const key = loadKey();
const A = partA(NEW, key), Aold = partA(OLD, key);
for (let i = 0; i < A.length; i++) if (Aold[i].pass && !A[i].pass) fail(`answer key: family ${A[i].name} passed this morning and fails now (top 3 ${A[i].top3.join(', ')})`);
if (A.filter((r) => r.pass).length < Aold.filter((r) => r.pass).length) fail('answer key: fewer families pass than this morning');
const B = partB(NEW), Bold = partB(OLD);
for (const r of B) if (r.rank > 3) fail(`own family: ${r.name} ranks #${r.rank} in its own ideal family (top 3: ${r.top3.join(', ')})`);
const C = partC(NEW), Cold = partC(OLD);
const D = partD(NEW);
// Where the key and the engine still disagree: for each failing family, the key's
// reasons next to the engine's own reason for each good fit it left out.
const disagree: string[] = [];
for (const r of A.filter((x) => !x.pass)) {
  const f = key.find((k) => k.id === r.id)!;
  const res = NEW.runMatchingEngine(f.answers);
  const third = res.matches[2];
  const lines: string[] = [];
  for (const w of r.wrongHits) lines.push(`  - **${NEW.getBreedById(w.id)!.name} is in the top 3.** Key: "${w.reason}". Engine: scores it ${NEW.scoreBreed(NEW.getBreedById(w.id)!, f.answers)}; no rule removes it.`);
  for (const g of f.good.filter((g) => !r.top3.includes(g.id))) {
    const b = NEW.getBreedById(g.id)!;
    const ruled = NEW.failedRules(b, f.answers);
    const eng = ruled.length ? `ruled out (${ruled.join(', ')})` : `scores ${NEW.scoreBreed(b, f.answers)} vs #3 ${third.name} ${third.fit}: ${explainGap(NEW, third, b, f.answers) || 'same factor scores; the tie-break put it lower'}`;
    lines.push(`  - **${b.name}** (key: good). Key: "${g.reason}". Engine: ${eng}.`);
  }
  disagree.push(`- **${r.name}**: shown ${res.matches.map((m) => `${m.name} ${m.fit}`).join(', ')}`, ...lines);
}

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
md.push(`## Test families: before vs after the 2026-12-17 size, kids and popularity change`, '');
md.push(`Scores are the 0-100 fit. "asked" = the breed typed in question 1; ⚠ = it failed a rule-out and shows a "Heads up" line.`, '');
md.push(`| Family | Before (live, 2026-12-17 am): top 3 · wildcard | After: top 3 · wildcard |`, `|---|---|---|`, ...rows, '');
md.push(`## Fairness checks`, '');
md.push(`Grid: ${combos} answer combinations × ${breeds.length} breeds.`, '');
md.push(`| Check | Breaks |`, `|---|---|`);
for (const k of ['grooming', 'experience', 'space', 'allergy-fit', 'allergy-ruleouts', 'allergy-top', 'allergy-top-asked', 'asked-rule-break', 'three-matches', 'three-matches-asked', 'score-unchanged', 'tie-order', 'mild-top3-shedding', 'mild-top3-shedding-fine', 'mild-ruleout', 'toy-line', 'size-fit', 'kids-middling', 'popularity-ties']) md.push(`| ${k} | ${counts[k] ?? 0} |`);
md.push(`| allergy-score-literal (reported, see report) | ${counts['allergy-score-literal'] ?? 0} |`);
md.push(`| relaxed-in-grid (how often rules had to loosen) | ${counts['relaxed-in-grid'] ?? 0} |`);
md.push(`| answer sets still tied at the #3 cut after closeness (unrounded score, then file order, decides; reported) | ${tieAtCut} |`, '');
md.push(`## Pressure test`, '');
md.push(`### A. Answer key`, '', `Before: ${Aold.filter((r) => r.pass).length}/${A.length} pass. After: ${A.filter((r) => r.pass).length}/${A.length} pass. (Required: no family that passed before fails now.)`, '');
md.push(`| Family | Before top 3 | After top 3 | Good (after) | Before | After |`, `|---|---|---|---|---|---|`);
const res = (r: any) => r.pass ? 'pass' : 'FAIL' + (r.wrongHits.length ? ': wrong ' + r.wrongHits.map((w: any) => w.id).join(', ') : ': under 2 good');
for (let i = 0; i < A.length; i++) md.push(`| ${A[i].name} | ${Aold[i].top3.join(', ')} | ${A[i].top3.join(', ')} | ${A[i].good} | ${res(Aold[i])} | ${res(A[i])} |`);
md.push('', `### Where the key and the engine still disagree`, '', ...disagree);
md.push('', `### B. Every breed in its own ideal family's top 3 (required)`, '', `Before: ${Bold.filter((r) => r.rank <= 3).length}/40. After: ${B.filter((r) => r.rank <= 3).length}/40.`, '');
for (const r of B.filter((x) => x.rank > 3)) md.push(`- ${r.name}: #${r.rank} (${r.fit}); beaten by ${r.beatenBy.map((x) => `${x.name} ${x.fit}: ${x.why}`).join('; ')}`);
md.push('', `### C. Top-3 spread over ${C.n} answer sets (reported, not tuned)`, '', `| Breed | Before | After |`, `|---|---|---|`);
for (const [name, v] of Object.entries(C.top).sort((x, y) => y[1] - x[1])) md.push(`| ${name} | ${Cold.top[name]} (${(100 * Cold.top[name] / C.n).toFixed(1)}%) | ${v} (${(100 * v / C.n).toFixed(1)}%) |`);
md.push('', `### D. Why #1 beat #4, 10 random answer sets`, '');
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
