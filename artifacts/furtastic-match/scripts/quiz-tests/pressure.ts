// Pressure test for the quiz matcher (2026-12-17, two-sided fit brief).
//   A. answer key: 30 families graded against scripts/quiz-tests/answer-key.json
//      (written blind, before the engine change; see the key's commit).
//   B. every breed has a home: each breed's own ideal family puts it in the top 3.
//   C. top-3 spread over the 8,640-set grid (reported, not failed).
//   D. explain the winner: one sentence on why #1 beat #4, from the factor scores.
// Standalone: node_modules/.bin/tsx scripts/quiz-tests/pressure.ts [tuned|new] [--json out.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { Breed, QuizAnswers } from '../../src/lib/matchingEngine';

type Engine = any;
const HERE = dirname(fileURLToPath(import.meta.url));

export interface KeyEntry { id: string; reason: string }
export interface KeyFamily { id: number; name: string; answers: QuizAnswers; good: KeyEntry[]; wrong: KeyEntry[] }

export function loadKey(): KeyFamily[] {
  return JSON.parse(readFileSync(join(HERE, 'answer-key.json'), 'utf8')).families;
}

// ----- A. The answer key -----
// Graded on the top 3 the family actually sees. A breed typed in question 1 is
// pinned there by request; the key leaves it unlisted, so it is neutral and the
// other two places must both be good fits.
export interface AResult { id: number; name: string; top3: string[]; good: number; wrongHits: KeyEntry[]; pass: boolean; missingGood: boolean }
export function partA(E: Engine, key: KeyFamily[]): AResult[] {
  return key.map((f) => {
    const top3 = E.runMatchingEngine(f.answers).matches.map((m: Breed) => m.id);
    const goodIds = new Set(f.good.map((g) => g.id));
    const good = top3.filter((id: string) => goodIds.has(id)).length;
    const wrongHits = f.wrong.filter((w) => top3.includes(w.id));
    return { id: f.id, name: f.name, top3, good, wrongHits, pass: good >= 2 && wrongHits.length === 0, missingGood: good < 2 };
  });
}

// ----- B. Every breed has a home -----
// The family built from a breed's own ratings: energy, space, experience, size,
// grooming and shedding. Kids slider 0 (kids aren't one of the breed's needs).
const SPACE_HOME: Record<number, string> = { 5: 'apartment', 4: 'apartment', 3: 'house-no-yard', 2: 'house-yard', 1: 'rural' };
const EXP_OWNER: Record<number, string> = { 1: 'first', 2: 'first', 3: 'some', 4: 'some', 5: 'seasoned' };
const SIZE_PICK: Record<number, string> = { 1: 'small', 2: 'small', 3: 'medium', 4: 'large', 5: 'large' };
const shedHigh = (b: Breed) => (b.shedding_varies && typeof b.shedding_high === 'number' ? b.shedding_high : b.shedding);
export function idealFamily(b: Breed): QuizAnswers {
  return {
    q1_mode: 'none', q1_breed1: '', q1_breed2: '', who: 'couple',
    activity: (b.activity_level - 1) * 25,
    space: SPACE_HOME[b.space],
    grooming: (b.grooming - 1) * 25,
    experience: EXP_OWNER[b.experience_level],
    size: SIZE_PICK[b.size_preference],
    kids: 0,
    // Mixes count at their high end for an allergy family (sheddingFor), so use it here too.
    allergy: shedHigh(b) <= 1 ? 'real' : shedHigh(b) <= 2 ? 'mild' : 'none',
  };
}
export interface BResult { id: string; name: string; rank: number; top3: string[]; fit: number; beatenBy: { name: string; fit: number; why: string }[] }
export function partB(E: Engine): BResult[] {
  const breeds: Breed[] = E.getAllBreeds();
  return breeds.map((b) => {
    const a = idealFamily(b);
    const r = E.runMatchingEngine(a);
    const top3 = r.matches.map((m: Breed) => m.id);
    const own = E.scoreBreed(b, a);
    // Rank among breeds that pass the rule-outs, in the engine's own order.
    const ranked = [...r.matches];
    let rank = top3.indexOf(b.id) + 1;
    if (rank === 0) {
      // Find where it would sit: count breeds the engine ranks above it.
      const all: Breed[] = breeds.filter((x) => E.failedRules(x, a).length === 0);
      const better = all.filter((x) => x.id !== b.id && (E.scoreBreed(x, a) > own ||
        (E.scoreBreed(x, a) === own && E.closenessGap(x, a) < E.closenessGap(b, a))));
      rank = better.length + 1;
    }
    const beatenBy = rank > 3 ? ranked.map((m: any) => ({ name: m.name, fit: m.fit, why: explainGap(E, m, b, a) })) : [];
    return { id: b.id, name: b.name, rank, top3, fit: own, beatenBy };
  });
}

// ----- C. The spread -----
export function partC(E: Engine): { n: number; top: Record<string, number> } {
  const base: any = { q1_mode: 'none', q1_breed1: '', q1_breed2: '', who: 'family' };
  const top: Record<string, number> = {}; let n = 0;
  for (const activity of [0, 25, 50, 75, 100]) for (const space of ['apartment', 'house-no-yard', 'house-yard', 'rural'])
  for (const experience of ['first', 'some', 'seasoned']) for (const size of ['small', 'medium', 'large', 'any'])
  for (const kids of [0, 30, 60, 100]) for (const allergy of ['none', 'mild', 'real']) for (const grooming of [0, 50, 100]) {
    n++;
    for (const m of E.runMatchingEngine({ ...base, activity, space, experience, size, kids, allergy, grooming }).matches) top[m.name] = (top[m.name] ?? 0) + 1;
  }
  for (const b of E.getAllBreeds()) top[b.name] = top[b.name] ?? 0;
  return { n, top };
}

// ----- D. Explain the winner -----
const HOME: Record<string, string> = { apartment: 'an apartment', 'house-no-yard': 'a house without a yard', 'house-yard': 'a house with a yard', rural: 'a rural home' };
const OWNER: Record<string, string> = { first: 'a first-time owner', some: 'an owner with some experience', seasoned: 'a seasoned owner' };
const toScale = (v: number) => Math.max(1, Math.min(5, Math.round((v * 4) / 100) + 1));

function phrase(E: Engine, key: string, loser: Breed, a: QuizAnswers): string {
  const hh = toScale(a.activity);
  switch (key) {
    case 'energy': return loser.activity_level > hh
      ? `has more energy than the household (${loser.activity_level} vs ${hh})`
      : `has less energy than the household wants (${loser.activity_level} vs ${hh})`;
    case 'space': {
      const need = E.SPACE_MIN_RATING[a.space] ?? 1;
      return loser.space < need ? `needs more room than ${HOME[a.space]} gives` : `needs far less room than ${HOME[a.space]} offers`;
    }
    case 'experience': {
      const max = E.EXPERIENCE_MAX[a.experience] ?? 2;
      return loser.experience_level > max ? `needs more experience than ${OWNER[a.experience]} has` : `needs far less experience than ${OWNER[a.experience]} brings`;
    }
    case 'kids': return `is rated lower with young children (${loser.good_with_kids} of 5)`;
    case 'allergy': return `sheds more (${E.sheddingFor(loser, a.allergy)} of 5) for an allergy family`;
    case 'grooming': return `needs more grooming than offered (${loser.grooming} vs ${toScale(a.grooming)})`;
    case 'size': return `is outside the chosen size`;
  }
  return key;
}

/** One sentence on why `win` beat `lose`, from the weighted factor points. Empty string if no factor separates them. */
export function explainGap(E: Engine, win: Breed, lose: Breed, a: QuizAnswers): string {
  const fw = E.factorFits(win, a), fl = E.factorFits(lose, a);
  const total = fw.reduce((s: number, f: any) => s + f.weight, 0);
  const deltas = fw.map((f: any, i: number) => ({ key: f.key, pts: (100 * f.weight * (f.fit - fl[i].fit)) / total }))
    .filter((d: any) => Math.abs(d.pts) >= 0.05);
  const lost = deltas.filter((d: any) => d.pts > 0).sort((x: any, y: any) => y.pts - x.pts);
  const gained = deltas.filter((d: any) => d.pts < 0).sort((x: any, y: any) => x.pts - y.pts);
  if (!lost.length) return '';
  const parts = lost.map((d: any) => `${phrase(E, d.key, lose, a)} (−${d.pts.toFixed(1)})`);
  let s = `the ${lose.name} ${parts.join(', and ')}`;
  if (gained.length) s += `, while the ${win.name} gave some back because it ${gained.map((d: any) => `${phrase(E, d.key, win, a)} (−${(-d.pts).toFixed(1)})`).join(', and ')}`;
  return s;
}

function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }
export function randomSets(n: number, seed = 20261217): QuizAnswers[] {
  const r = rng(seed); const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const out: QuizAnswers[] = [];
  for (let i = 0; i < n; i++) out.push({
    q1_mode: 'none', q1_breed1: '', q1_breed2: '', who: pick(['family', 'couple', 'solo']),
    activity: pick([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]), space: pick(['apartment', 'house-no-yard', 'house-yard', 'rural']),
    grooming: pick([0, 20, 40, 60, 80, 100]), experience: pick(['first', 'some', 'seasoned']), size: pick(['small', 'medium', 'large', 'any']),
    kids: pick([0, 20, 40, 60, 80, 100]), allergy: pick(['none', 'none', 'mild', 'real']),
  } as QuizAnswers);
  return out;
}
export interface DResult { answers: QuizAnswers; first: string; firstFit: number; fourth: string; fourthFit: number; sentence: string; flagged: boolean }
export function partD(E: Engine, sets = randomSets(10)): DResult[] {
  return sets.map((a) => {
    const r = E.runMatchingEngine(a);
    const pool = E.getAllBreeds().filter((b: Breed) => E.failedRules(b, a).length === 0)
      .map((b: Breed) => ({ b, fit: E.scoreBreed(b, a), raw: E.rawScore(b, a), gap: E.closenessGap(b, a) }))
      .sort((x: any, y: any) => y.fit - x.fit || x.gap - y.gap || y.raw - x.raw);
    const one = r.matches[0], four = pool.find((p: any) => !r.matches.some((m: Breed) => m.id === p.b.id))!;
    const why = explainGap(E, one, four.b, a);
    const sentence = why
      ? `The ${one.name} (${one.fit}) beat the ${four.b.name} (${four.fit}) because ${why}.`
      : `The ${one.name} (${one.fit}) and the ${four.b.name} (${four.fit}) score the same on every factor; the order comes from the tie-break.`;
    return { answers: a, first: one.name, firstFit: one.fit, fourth: four.b.name, fourthFit: four.fit, sentence, flagged: !why };
  });
}

// ----- Standalone -----
async function main() {
  const which = process.argv[2] ?? 'new';
  const E = which === 'tuned' ? await import('./old/matchingEngine.tuned') : await import('../../src/lib/matchingEngine');
  const out: any = { engine: which };
  try { out.A = partA(E, loadKey()); } catch (e) { out.A = `no key: ${(e as Error).message}`; }
  out.B = partB(E); out.C = partC(E); out.D = partD(E);
  const j = process.argv.indexOf('--json');
  if (j > 0) writeFileSync(process.argv[j + 1], JSON.stringify(out, null, 1));
  if (Array.isArray(out.A)) console.log(`A: ${out.A.filter((x: AResult) => x.pass).length}/${out.A.length} pass`);
  const bFail = out.B.filter((x: BResult) => x.rank > 3);
  console.log(`B: ${40 - bFail.length}/40 in own top 3. Misses: ${bFail.map((x: BResult) => `${x.name} (#${x.rank})`).join(', ') || 'none'}`);
  const top = Object.entries(out.C.top as Record<string, number>).sort((a, b) => b[1] - a[1]);
  console.log(`C: ${top.slice(0, 10).map(([k, v]) => `${k} ${(100 * v / out.C.n).toFixed(1)}%`).join(' · ')}`);
  console.log(`D: ${out.D.filter((x: DResult) => x.flagged).length} flagged`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
