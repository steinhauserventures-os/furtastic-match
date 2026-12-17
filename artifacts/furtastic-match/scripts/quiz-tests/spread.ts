// Top-3 spread over the sense-check grid (8,640 answer sets): how often each
// breed reaches the top 3. Usage: tsx scripts/quiz-tests/spread.ts [v2|new]
import * as NEW from '../../src/lib/matchingEngine';
import * as V2 from './old/matchingEngine.v2';
const E: any = process.argv[2] === 'v2' ? V2 : NEW;
const base: any = { q1_mode: 'none', q1_breed1: '', q1_breed2: '', who: 'family' };
const top: Record<string, number> = {}; let n = 0;
for (const activity of [0, 25, 50, 75, 100]) for (const space of ['apartment', 'house-no-yard', 'house-yard', 'rural'])
for (const experience of ['first', 'some', 'seasoned']) for (const size of ['small', 'medium', 'large', 'any'])
for (const kids of [0, 30, 60, 100]) for (const allergy of ['none', 'mild', 'real']) for (const grooming of [0, 50, 100]) {
  n++;
  for (const m of E.runMatchingEngine({ ...base, activity, space, experience, size, kids, allergy, grooming }).matches) top[m.name] = (top[m.name] ?? 0) + 1;
}
const all = E.getAllBreeds().map((b: any) => b.name);
console.log(JSON.stringify({ n, top: Object.fromEntries(all.map((k: string) => [k, top[k] ?? 0]).sort((a: any, b: any) => b[1] - a[1])) }));
