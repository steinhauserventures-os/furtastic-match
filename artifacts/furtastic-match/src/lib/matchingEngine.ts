import breedsData from '../data/breeds.json';
import akcPopularity from '../data/akcPopularity.json';

// FurtasticMatch matching method, version 2 (2026-12-15).
// Spec: sv-os/businesses/furtasticmatch/research/fm-matching-method-v2.md
//
// Two steps:
//   1. Rule out the real problems (RULE_OUT below). If fewer than
//      MIN_SURVIVORS breeds are left, loosen the rules in RELAX_ORDER.
//   2. Score what's left: each factor gives a fit from 0 to 1, the score is
//      round(100 × weighted average). Factors that don't apply get weight 0.

// ============================================================================
// TUNING — every weight, penalty and limit the matcher uses. Change them here.
// ============================================================================

/** Factor weights. Kids is the most it can weigh; it is scaled by the kids slider (0-100). */
export const WEIGHTS = {
  energy: 25,
  space: 15,
  experience: 15,
  kidsMax: 15,
  allergyMild: 20, // was 10 (v2); raised 2026-12-17 so mild-allergy top 3s skip shedding-4/5 breeds
  allergyReal: 20,
  grooming: 10,
  size: 10, // 0 when the visitor picked "any size"
} as const;

/** How much fit (out of 1) each step of mismatch costs. */
export const PENALTIES = {
  energyAbove: 0.30, // per step the dog's energy is ABOVE the household's
  energyBelow: 0.15, // per step the dog's energy is BELOW the household's
  spaceShort: 0.30, // per step the dog's apartment rating is under what the home needs
  experienceOver: 0.35, // per step the dog needs more experience than the owner has
  allergyMild: 0.30, // per shedding step above ALLERGY_FREE_SHEDDING.mild; was 0.20 (v2). Keep under 0.45 or a mild fit drops below a real one
  allergyReal: 0.30, // per shedding step above ALLERGY_FREE_SHEDDING.real
  groomingOver: 0.30, // per step the dog needs more grooming than offered
  sizeOutside: 0.40, // per size step outside SIZE_RULE_RANGES, for a size 2+ steps outside SIZE_RANGES
  sizeEdge: 0.13, // a size that was a full fit before 2026-12-17 but is one step outside the quiz's pound range (SIZE_RANGES): a partial fit, never a rule-out. Keep under sizeOutside
} as const;

/** Lowest `space` (apartment-friendliness, 1-5) each home can take without a penalty. */
export const SPACE_MIN_RATING: Record<string, number> = {
  apartment: 4,
  'house-no-yard': 3,
  'house-yard': 1,
  rural: 1,
};

/** Highest `experience_level` (1-5) each owner can take without a penalty. */
export const EXPERIENCE_MAX: Record<string, number> = { first: 2, some: 4, seasoned: 5 };

/**
 * Size ranges on the breed `size_preference` scale (1 tiny - 5 very large): a full
 * fit only for sizes inside the quiz's own pound range (2026-12-17; was medium 2-4,
 * large 3-5). Quiz wording: Small "under 25 lbs" -> 1-2 (toy, small);
 * Medium "25-60 lbs" -> 3; Large "60+ lbs" -> 4-5 (large, very large).
 */
export const SIZE_RANGES: Record<string, [number, number]> = {
  small: [1, 2],
  medium: [3, 3],
  large: [4, 5],
  any: [1, 5],
};

/**
 * The size ranges as they were before 2026-12-17. Rule-outs and any size two or more
 * steps outside SIZE_RANGES still use these, so those cases behave exactly as before
 * (the change only touches the edges of each range).
 */
export const SIZE_RULE_RANGES: Record<string, [number, number]> = {
  small: [1, 2],
  medium: [2, 4],
  large: [3, 5],
  any: [1, 5],
};

/** Kids (2026-12-17): when kids matter (slider at least this), a breed rated `rating` with young children loses `points` off its 0-100 score. Never a rule-out. */
export const KIDS_MIDDLING = {
  sliderAtLeast: 60,
  rating: 3,
  points: 3,
} as const;

/** Shedding (1-5) at or below this costs nothing, per allergy answer. */
export const ALLERGY_FREE_SHEDDING = { mild: 2, real: 1 } as const;

/** Step 1 rule-outs. */
export const RULE_OUT = {
  sizeSteps: 2, // removed if this many size steps (or more) outside the chosen range
  kidsSliderAtLeast: 60, // the kids rule applies when the kids slider is at least this
  kidsRatingAtMost: 2, // ...and removes breeds rated this or lower for young children
  allergySheddingAtLeast: 4, // a real allergy removes breeds shedding this or more
  firstTimerExperienceAtLeast: 5, // a first-time owner: removes breeds needing this experience or more
} as const;

/** Never come up empty: loosen rules (in this order) until this many breeds survive. */
export const MIN_SURVIVORS = 4;
export const RELAX_ORDER: RuleId[] = ['size', 'experience']; // allergy and kids never loosen

/**
 * Tie-break (2026-12-17). Among breeds with the same shown score, the one whose
 * needs sit closest to what the family offers ranks higher. Closeness adds up the
 * gaps on the "limit" factors, in steps on the breed's own 1-5 scale:
 *   space:      |breed.space - TIE_BREAK_SPACE_OFFERED[home]|
 *   experience: |breed.experience_level - EXPERIENCE_MAX[owner]|
 *   grooming:   |breed.grooming - grooming the family offers|
 *   allergy:    shedding above ALLERGY_FREE_SHEDDING (mild/real only; shedding
 *               less never counts against a dog for an allergy)
 * A dog needing much LESS than the family offers is a gap too (except allergy).
 * The shown score never changes; this only orders equal scores.
 */
export const TIE_BREAK_SPACE_OFFERED: Record<string, number> = {
  apartment: 5, // the most apartment-friendly dogs use an apartment exactly
  'house-no-yard': 3,
  'house-yard': 2,
  rural: 1, // dogs that need the most room
};

/** Toy dogs with young kids (2026-12-17): a "Heads up" line only, never a score change. */
export const TOY_CAUTION = {
  kidsSliderAtLeast: 60, // shown when the kids slider is at least this...
  sizeAtMost: 1, // ...on a match whose size_preference is this or smaller
} as const;

// Only factors with a fit at or above this can be shown as "why this matched".
const FULL_FIT = 1;

// ============================================================================

export type Allergy = 'none' | 'mild' | 'real';
export type RuleId = 'size' | 'kids' | 'allergy' | 'experience';
/** Which rule an asked-about breed failed, for its "Heads up" line. */
export type WarningCode = 'allergy' | 'kids' | 'experience' | 'size-big' | 'size-small';

export interface QuizAnswers {
  q1_mode: 'none' | 'one' | 'two';
  q1_breed1: string;
  q1_breed2: string;
  who: string;
  activity: number;
  space: string;
  grooming: number;
  experience: string;
  size: string;
  kids: number;
  /** Added 2026-12-15 (question 9). Missing on older saved answers: treated as 'none'. */
  allergy?: Allergy;
}

export interface Breed {
  id: string;
  slug: string;
  name: string;
  emoji: string;
  illustration_bg: string[];
  size: string;
  activity_level: number;
  space: number;
  grooming: number;
  /** AKC "Shedding Level", 1-5. Mixes: rounded-up middle of the two parents. */
  shedding: number;
  /** Mixes the AKC doesn't rate (doodles etc.): coat varies by generation. */
  shedding_varies?: boolean;
  /** Mixes only: the high end of the likely range (the higher-shedding parent). */
  shedding_high?: number;
  experience_level: number;
  good_with_kids: number;
  size_preference: number;
  /** No longer used in scoring (2026-12-15); kept in the data file. */
  lifestyle: number;
  wildcard_eligible: boolean;
  sponsored: boolean;
  last_updated: string;
  affiliate_link: string;
  description: string;
  why_it_fits: { family: string; couple: string; solo: string };
  meta_title: string;
  meta_description: string;
  breed_page_content: {
    intro: string;
    traits: string;
    family_fit: string;
    grooming: string;
    activity: string;
    cost: string;
    fun_fact?: string;
  };
}

// `fit` is the 0-100 match score; matches are sorted by it. `asked` marks a
// breed the visitor named in question 1: it is kept in the top 3 (taking the
// #3 spot if its score would rank lower) and gets a badge. `warning` is set
// only on an asked-about breed that fails a rule-out. `score` equals `fit`
// and is kept for older callers.
// `toyCaution` is set on any shown match that gets the toy-dogs-with-kids line.
export type Scored = Breed & { score: number; fit: number; asked: boolean; warning: WarningCode | null; toyCaution: boolean };
export interface MatchResult {
  matches: Scored[];
  wildcard: Scored | null;
  /** True when a rule had to loosen to find enough breeds ("closest fits"). */
  relaxed: boolean;
  allergy: Allergy;
}

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function fuzzyMatchBreed(input: string, breed: Breed): boolean {
  const inp = input.toLowerCase().trim();
  if (!inp || inp.length < 2) return false;
  const name = breed.name.toLowerCase();
  const slug = breed.slug;
  if (name.includes(inp) || slug.includes(inp.replace(/\s+/g, '-'))) return true;
  const inputWords = inp.split(/\s+/);
  const breedWords = name.split(/[\s-]+/);
  return inputWords.some(iw =>
    breedWords.some(bw => {
      if (bw.length < 3) return false;
      const maxDist = Math.floor(Math.max(iw.length, bw.length) / 4);
      return levenshtein(iw, bw) <= maxDist;
    })
  );
}

// How strongly a typed name points at a breed: 3 exact, 2 one contains the
// other, 1 a close spelling of one word, 0 no match.
function matchStrength(input: string, breed: Breed): number {
  const inp = input.toLowerCase().trim();
  const name = breed.name.toLowerCase();
  if (inp === name || inp.replace(/\s+/g, '-') === breed.slug) return 3;
  if (name.includes(inp) || inp.includes(name)) return 2;
  return fuzzyMatchBreed(input, breed) ? 1 : 0;
}

// The single breed a typed name means, or null. Picking one (not every fuzzy
// hit) matters for the "You asked about this one" badge: "Golden Retriever"
// must not also mark Labrador Retriever. Ties go to the first breed in the list.
function bestBreedFor(input: string, breeds: Breed[]): Breed | null {
  let best: Breed | null = null;
  let bestScore = 0;
  for (const b of breeds) {
    const sc = matchStrength(input, b);
    if (sc > bestScore) { best = b; bestScore = sc; }
  }
  return best;
}

// ----- Shared answer→scale helpers (single source of truth for scoring AND explainMatch) -----

// 0-100 slider (activity, grooming) → 1-5 breed scale.
const sliderToScale = (v: number) => Math.max(1, Math.min(5, Math.round((v * 4) / 100) + 1));
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function allergyOf(answers: Pick<QuizAnswers, 'allergy'>): Allergy {
  return answers.allergy === 'mild' || answers.allergy === 'real' ? answers.allergy : 'none';
}

/** The shedding rating to use: mixes count at their high end for any allergy family. */
export function sheddingFor(breed: Breed, allergy: Allergy): number {
  if (allergy !== 'none' && breed.shedding_varies && typeof breed.shedding_high === 'number') {
    return breed.shedding_high;
  }
  return breed.shedding;
}

function sizeRange(answers: QuizAnswers, ranges: Record<string, [number, number]> = SIZE_RANGES): [number, number] | null {
  return answers.size && answers.size !== 'any' && answers.size in ranges ? ranges[answers.size] : null;
}

/** Signed size steps outside the chosen range: >0 bigger, <0 smaller, 0 inside or "any".
 *  `ranges` defaults to the rule ranges (SIZE_RULE_RANGES), which rule-outs and warnings use. */
function sizeStepsOutside(breed: Breed, answers: QuizAnswers, ranges: Record<string, [number, number]> = SIZE_RULE_RANGES): number {
  const r = sizeRange(answers, ranges);
  if (!r) return 0;
  if (breed.size_preference > r[1]) return breed.size_preference - r[1];
  if (breed.size_preference < r[0]) return breed.size_preference - r[0];
  return 0;
}

// ----- Step 1: rule-outs -----

/** Every Step 1 rule this breed fails for these answers (before any loosening). */
export function failedRules(breed: Breed, answers: QuizAnswers): RuleId[] {
  const out: RuleId[] = [];
  const allergy = allergyOf(answers);
  if (allergy === 'real' && sheddingFor(breed, allergy) >= RULE_OUT.allergySheddingAtLeast) out.push('allergy');
  if (answers.kids >= RULE_OUT.kidsSliderAtLeast && breed.good_with_kids <= RULE_OUT.kidsRatingAtMost) out.push('kids');
  if (answers.experience === 'first' && breed.experience_level >= RULE_OUT.firstTimerExperienceAtLeast) out.push('experience');
  if (Math.abs(sizeStepsOutside(breed, answers)) >= RULE_OUT.sizeSteps) out.push('size');
  return out;
}

// ----- Step 2: fit, 0 to 1 per factor -----

export interface FactorFit {
  key: 'energy' | 'space' | 'experience' | 'kids' | 'allergy' | 'grooming' | 'size';
  weight: number;
  fit: number;
}

export function factorFits(breed: Breed, answers: QuizAnswers): FactorFit[] {
  const allergy = allergyOf(answers);

  // Energy — target, lopsided: too much energy is worse than too little.
  const household = sliderToScale(answers.activity);
  const gap = breed.activity_level - household;
  const energy = clamp01(1 - (gap > 0 ? gap * PENALTIES.energyAbove : -gap * PENALTIES.energyBelow));

  // Space — limit: only a dog less apartment-friendly than the home needs loses points.
  const need = SPACE_MIN_RATING[answers.space] ?? 1;
  const space = clamp01(1 - Math.max(0, need - breed.space) * PENALTIES.spaceShort);

  // Experience — limit.
  const maxExp = EXPERIENCE_MAX[answers.experience] ?? EXPERIENCE_MAX.first;
  const experience = clamp01(1 - Math.max(0, breed.experience_level - maxExp) * PENALTIES.experienceOver);

  // Kids — strength: good-with-young-children 1 → 0, 5 → 1, weighted by the slider.
  const kids = clamp01((breed.good_with_kids - 1) / 4);
  const kidsWeight = WEIGHTS.kidsMax * Math.max(0, Math.min(100, answers.kids)) / 100;

  // Allergy — limit on shedding. Weight 0 when nobody has an allergy.
  const shed = sheddingFor(breed, allergy);
  const allergyFit = allergy === 'mild'
    ? clamp01(1 - Math.max(0, shed - ALLERGY_FREE_SHEDDING.mild) * PENALTIES.allergyMild)
    : allergy === 'real'
      ? clamp01(1 - Math.max(0, shed - ALLERGY_FREE_SHEDDING.real) * PENALTIES.allergyReal)
      : 1;
  const allergyWeight = allergy === 'mild' ? WEIGHTS.allergyMild : allergy === 'real' ? WEIGHTS.allergyReal : 0;

  // Grooming — limit: less grooming than offered costs nothing.
  const offered = sliderToScale(answers.grooming);
  const grooming = clamp01(1 - Math.max(0, breed.grooming - offered) * PENALTIES.groomingOver);

  // Size — a full fit only inside SIZE_RANGES (the quiz's pound range). A size that
  // used to count as a full fit but sits one step outside the pound range is now a
  // partial fit (PENALTIES.sizeEdge). Everything else keeps the old result:
  // PENALTIES.sizeOutside per step outside SIZE_RULE_RANGES. The change only ever
  // tightens; it never makes a size fit better than before. Weight 0 for "any size".
  const stepsFit = Math.abs(sizeStepsOutside(breed, answers, SIZE_RANGES));
  const stepsRule = Math.abs(sizeStepsOutside(breed, answers, SIZE_RULE_RANGES));
  const size = clamp01(stepsFit === 0 ? 1
    : stepsRule === 0 && stepsFit === 1 ? 1 - PENALTIES.sizeEdge
    : 1 - stepsRule * PENALTIES.sizeOutside);
  const sizeWeight = sizeRange(answers) ? WEIGHTS.size : 0;

  return [
    { key: 'energy', weight: WEIGHTS.energy, fit: energy },
    { key: 'space', weight: WEIGHTS.space, fit: space },
    { key: 'experience', weight: WEIGHTS.experience, fit: experience },
    { key: 'kids', weight: kidsWeight, fit: kids },
    { key: 'allergy', weight: allergyWeight, fit: allergyFit },
    { key: 'grooming', weight: WEIGHTS.grooming, fit: grooming },
    { key: 'size', weight: sizeWeight, fit: size },
  ];
}

/** Points a middling kids rating loses when kids matter (KIDS_MIDDLING); 0 otherwise. */
export function kidsMiddlingPoints(breed: Breed, answers: QuizAnswers): number {
  return answers.kids >= KIDS_MIDDLING.sliderAtLeast && breed.good_with_kids === KIDS_MIDDLING.rating ? KIDS_MIDDLING.points : 0;
}

/** 100 × the weighted average of the factor fits, less any kids points, unrounded (used to break ties). */
export function rawScore(breed: Breed, answers: QuizAnswers): number {
  const fits = factorFits(breed, answers);
  const total = fits.reduce((s, f) => s + f.weight, 0);
  if (total <= 0) return 0;
  const sum = fits.reduce((s, f) => s + f.weight * f.fit, 0);
  return Math.max(0, Math.min(100, (100 * sum) / total - kidsMiddlingPoints(breed, answers)));
}

/**
 * AKC popularity rank (src/data/akcPopularity.json: the AKC's 2025 list). Used only
 * as the last tie-break before file order; never part of the score, never shown.
 * Breeds the AKC doesn't rank (mixes) come after every ranked breed.
 */
export const POPULARITY_RANK: Record<string, number> = { ...(akcPopularity as { rank: Record<string, number> }).rank };
export function popularityRank(id: string): number {
  return POPULARITY_RANK[id] ?? Number.POSITIVE_INFINITY;
}

/** Tie-break gap: how far the breed's needs sit from what the family offers (smaller = closer). */
export function closenessGap(breed: Breed, answers: QuizAnswers): number {
  const allergy = allergyOf(answers);
  const space = Math.abs(breed.space - (TIE_BREAK_SPACE_OFFERED[answers.space] ?? TIE_BREAK_SPACE_OFFERED.rural));
  const experience = Math.abs(breed.experience_level - (EXPERIENCE_MAX[answers.experience] ?? EXPERIENCE_MAX.first));
  const grooming = Math.abs(breed.grooming - sliderToScale(answers.grooming));
  const shed = allergy === 'none' ? 0 : Math.max(0, sheddingFor(breed, allergy) - ALLERGY_FREE_SHEDDING[allergy]);
  return space + experience + grooming + shed;
}

/** True when this breed gets the toy-dogs-with-kids "Heads up" line for these answers. */
export function toyCautionFor(breed: Breed, answers: QuizAnswers): boolean {
  return answers.kids >= TOY_CAUTION.kidsSliderAtLeast && breed.size_preference <= TOY_CAUTION.sizeAtMost;
}

/** The toy-dogs-with-kids line (same "Heads up" style). */
export const TOY_CAUTION_TEXT = 'Heads up: very small dogs can get hurt by rough play, so supervise young kids closely.';

/** The 0-100 fit score shown on the page: round(100 × weighted average of the factor fits). */
export function scoreBreed(breed: Breed, answers: QuizAnswers): number {
  return Math.round(rawScore(breed, answers));
}

// ----- Personalization for the results page -----
// Display labels keyed off the same answer values the quiz stores.
const ACTIVITY_LABEL = ['', 'laid-back', 'easygoing', 'moderately active', 'very active', 'high-energy'];
const GROOMING_LABEL = ['', 'minimal', 'low', 'moderate', 'regular', 'high'];
const SPACE_LABEL: Record<string, string> = {
  apartment: 'apartment or small space',
  'house-no-yard': 'home',
  'house-yard': 'house with a yard',
  rural: 'wide-open space',
};
const SIZE_LABEL: Record<string, string> = {
  small: 'small',
  medium: 'medium-sized',
  large: 'large',
  any: '',
};

export interface MatchExplanation {
  // who-appropriate authored sentence (family / couple / solo)
  blurb: string;
  // up to 3 reflective reasons tying the user's answers to this breed
  reasons: string[];
}

// Builds the "why this matched you" content from the SAME factor fits the
// score uses. Only a factor that counted (weight > 0) and fits fully (1.0) can
// be a reason, so a reason is never a claim the scoring didn't make. Reasons
// are listed heaviest factor first.
export function explainMatch(breed: Breed, answers: QuizAnswers): MatchExplanation {
  const blurb =
    answers.who === 'couple' ? breed.why_it_fits.couple :
    answers.who === 'solo' ? breed.why_it_fits.solo :
    breed.why_it_fits.family;

  const reasons: { weight: number; text: string }[] = [];
  for (const f of factorFits(breed, answers)) {
    if (f.weight <= 0 || f.fit < FULL_FIT) continue;
    let text = '';
    switch (f.key) {
      case 'energy':
        text = `Energy level fits your ${ACTIVITY_LABEL[sliderToScale(answers.activity)]} household.`;
        break;
      case 'space':
        if (answers.space in SPACE_LABEL) text = `Well-suited to your ${SPACE_LABEL[answers.space]}.`;
        break;
      case 'experience':
        text =
          answers.experience === 'first' ? 'Beginner-friendly — a solid pick for a first-time owner.' :
          answers.experience === 'seasoned' ? (breed.experience_level >= 3 ? 'Rewarding for an experienced owner like you.' : '') :
          'A good fit for your level of dog experience.';
        break;
      case 'kids':
        if (answers.kids >= RULE_OUT.kidsSliderAtLeast) text = 'Known for being great with kids — which you told us matters.';
        break;
      case 'allergy':
        text = 'Sheds less than most breeds, which some allergy sufferers find easier.';
        break;
      case 'grooming':
        text = `Grooming needs fit the ${GROOMING_LABEL[sliderToScale(answers.grooming)]} upkeep you picked.`;
        break;
      case 'size':
        text = `Lands right in your preferred ${SIZE_LABEL[answers.size]} size range.`;
        break;
    }
    if (text) reasons.push({ weight: f.weight, text });
  }
  reasons.sort((a, b) => b.weight - a.weight); // stable: ties keep factor order
  return { blurb, reasons: reasons.slice(0, 3).map((r) => r.text) };
}

// ----- "Heads up" line for an asked-about breed that fails a rule-out -----

const WARNING_ORDER: RuleId[] = ['allergy', 'kids', 'experience', 'size'];

function warningFor(breed: Breed, answers: QuizAnswers, failed: RuleId[]): WarningCode | null {
  const rule = WARNING_ORDER.find((r) => failed.includes(r));
  if (!rule) return null;
  if (rule === 'size') return sizeStepsOutside(breed, answers) > 0 ? 'size-big' : 'size-small';
  return rule;
}

/** The honest line shown under an asked-about breed that failed a rule-out. */
export function warningText(breed: Pick<Breed, 'name' | 'shedding_varies'>, code: WarningCode): string {
  switch (code) {
    case 'allergy':
      return breed.shedding_varies
        ? `Heads up: ${breed.name} coats vary, and some shed a lot, which matters with a real allergy.`
        : `Heads up: the ${breed.name} sheds a lot, which matters with a real allergy.`;
    case 'kids':
      return `Heads up: the American Kennel Club rates the ${breed.name} low with young children, which you told us matters.`;
    case 'experience':
      return `Heads up: the ${breed.name} is a lot of dog for a first-time owner.`;
    case 'size-big':
      return `Heads up: the ${breed.name} is much bigger than the size you picked.`;
    case 'size-small':
      return `Heads up: the ${breed.name} is much smaller than the size you picked.`;
  }
}

// ----- The engine -----

export function runMatchingEngine(answers: QuizAnswers, breedList?: Breed[]): MatchResult {
  const breeds = breedList ?? (breedsData as Breed[]);
  const allergy = allergyOf(answers);

  // Step 1: rule-outs, loosening size then experience until enough survive.
  const failedById = new Map(breeds.map((b) => [b.id, failedRules(b, answers)]));
  const active = new Set<RuleId>(['size', 'kids', 'allergy', 'experience']);
  const passes = (b: Breed) => failedById.get(b.id)!.every((r) => !active.has(r));
  let relaxed = false;
  for (const rule of RELAX_ORDER) {
    if (breeds.filter(passes).length >= MIN_SURVIVORS) break;
    active.delete(rule);
    relaxed = true;
  }

  // Step 2: score every breed.
  const namedInputs = [answers.q1_breed1, answers.q1_breed2].filter(s => s && s.trim().length > 1);
  const askedIds = new Set(namedInputs.map((inp) => bestBreedFor(inp, breeds)?.id).filter(Boolean));
  const raw = new Map(breeds.map((b) => [b.id, rawScore(b, answers)]));
  const scored: Scored[] = breeds.map((b) => {
    const fit = Math.round(raw.get(b.id)!);
    const asked = askedIds.has(b.id);
    const stillFailed = failedById.get(b.id)!.filter((r) => active.has(r));
    const warning = asked ? warningFor(b, answers, stillFailed) : null;
    return { ...b, score: fit, fit, asked, warning, toyCaution: toyCautionFor(b, answers) };
  });
  // Sort by fit (the shown score), highest first. Equal shown scores go to the
  // breed closest to what the family offers (closenessGap, 2026-12-17), then to
  // the higher unrounded score, then to the more popular breed (AKC rank), then
  // to the data file's order (the sort is stable).
  const gap = new Map(breeds.map((b) => [b.id, closenessGap(b, answers)]));
  const pop = (id: string) => popularityRank(id);
  scored.sort((a, b) => b.fit - a.fit || gap.get(a.id)! - gap.get(b.id)! || raw.get(b.id)! - raw.get(a.id)!
    || (pop(a.id) === pop(b.id) ? 0 : pop(a.id) < pop(b.id) ? -1 : 1));
  const pool = scored.filter(passes);

  // Asked-about breeds always stay in the top 3, even one that fails a
  // rule-out (it then carries a "Heads up" line). One that would fall out
  // takes the lowest spot; the rest of the top 3 still sorts by score above
  // it. (Question 1 takes at most two breeds, so both always fit.)
  const askedAll = scored.filter((b) => b.asked).slice(0, 2);
  const head = pool.slice(0, 3);
  const askedOut = askedAll.filter((b) => !head.includes(b));
  for (let i = head.length - 1, drop = askedOut.length; i >= 0 && drop > 0; i--) {
    if (!head[i].asked) { head.splice(i, 1); drop--; }
  }
  const matches = [...head, ...askedOut].slice(0, 3);
  const topIds = new Set(matches.map((b) => b.id));
  // Wildcard: the best-scoring eligible breed outside the top 3 that passes every rule-out.
  const wildcard = pool.find((b) => !topIds.has(b.id) && b.wildcard_eligible) || null;
  return { matches, wildcard, relaxed, allergy };
}

// Result link format: base64 JSON
//   [id1, id2, id3, wildcardId, [fit1, fit2, fit3, wildcardFit], [askedId, ...], extra]
// The 5th element (fit scores) was added 2026-12-14 (batch 1); older links have
// only 4 elements and decode with `fits: null`, so the page hides the percentage
// rather than showing a made-up number. The 6th element (ids of the breeds the
// visitor asked about) was added in batch 2; links without it show no badge.
// The 7th element (2026-12-15, quiz v2) is an object, written only when there
// is something to say: { a: 'mild'|'real' (allergy), x: 1 (rules loosened),
// w: { breedId: WarningCode }, t: [breedId] (toy-dogs-with-kids line, 2026-12-17) }. Links without it read as allergy 'none',
// not loosened, no warnings. When it is written, the 6th is always written too
// (as [] if nobody was asked about) so positions never shift.
export interface ResultExtras {
  allergy?: Allergy;
  relaxed?: boolean;
  warnings?: Record<string, WarningCode>;
  /** Ids of shown matches that get the toy-dogs-with-kids line (2026-12-17). */
  toyCaution?: string[];
}

export function encodeResults(
  matchIds: string[],
  wildcardId: string | null,
  fits?: (number | null)[],
  askedIds?: string[],
  extras?: ResultExtras,
): string {
  const arr: unknown[] = [...matchIds, wildcardId];
  const extra: Record<string, unknown> = {};
  if (extras?.allergy && extras.allergy !== 'none') extra.a = extras.allergy;
  if (extras?.relaxed) extra.x = 1;
  if (extras?.warnings && Object.keys(extras.warnings).length) extra.w = extras.warnings;
  if (extras?.toyCaution && extras.toyCaution.length) extra.t = extras.toyCaution;
  const hasExtra = Object.keys(extra).length > 0;
  if (fits) arr.push(fits);
  if (fits && ((askedIds && askedIds.length) || hasExtra)) arr.push(askedIds ?? []);
  if (fits && hasExtra) arr.push(extra);
  return btoa(JSON.stringify(arr));
}

const cleanFit = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null;

const WARNING_CODES: WarningCode[] = ['allergy', 'kids', 'experience', 'size-big', 'size-small'];

export function decodeResults(hash: string): {
  matchIds: string[];
  wildcardId: string | null;
  fits: { matches: (number | null)[]; wildcard: number | null } | null;
  askedIds: string[];
  allergy: Allergy;
  relaxed: boolean;
  warnings: Record<string, WarningCode>;
  toyCaution: string[];
} {
  try {
    const arr = JSON.parse(atob(hash)) as unknown[];
    const raw = Array.isArray(arr[4]) ? (arr[4] as unknown[]) : null;
    const asked = Array.isArray(arr[5]) ? (arr[5] as unknown[]).filter((x): x is string => typeof x === 'string') : [];
    const ex = arr[6] && typeof arr[6] === 'object' && !Array.isArray(arr[6]) ? (arr[6] as Record<string, unknown>) : {};
    const warnings: Record<string, WarningCode> = {};
    if (ex.w && typeof ex.w === 'object') {
      for (const [id, code] of Object.entries(ex.w as Record<string, unknown>)) {
        if (WARNING_CODES.includes(code as WarningCode)) warnings[id] = code as WarningCode;
      }
    }
    return {
      matchIds: arr.slice(0, 3) as string[],
      wildcardId: (arr[3] as string | null) ?? null,
      fits: raw ? { matches: raw.slice(0, 3).map(cleanFit), wildcard: cleanFit(raw[3]) } : null,
      askedIds: asked,
      allergy: ex.a === 'mild' || ex.a === 'real' ? ex.a : 'none',
      relaxed: ex.x === 1,
      warnings,
      toyCaution: Array.isArray(ex.t) ? (ex.t as unknown[]).filter((x): x is string => typeof x === 'string') : [],
    };
  } catch {
    return { matchIds: [], wildcardId: null, fits: null, askedIds: [], allergy: 'none', relaxed: false, warnings: {}, toyCaution: [] };
  }
}

export function getBreedById(id: string): Breed | undefined {
  return (breedsData as Breed[]).find((b) => b.id === id);
}

export function getBreedBySlug(slug: string): Breed | undefined {
  return (breedsData as Breed[]).find((b) => b.slug === slug);
}

export function getAllBreeds(): Breed[] {
  return breedsData as Breed[];
}
