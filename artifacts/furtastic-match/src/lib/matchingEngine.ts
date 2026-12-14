import breedsData from '../data/breeds.json';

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
  experience_level: number;
  good_with_kids: number;
  size_preference: number;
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

// `fit` is the plain 0-100 match score from scoreBreed; matches are sorted by
// it. `asked` marks a breed the visitor named in question 1: it is kept in the
// top 3 (taking the #3 spot if its score would rank lower) and gets a badge.
// `score` equals `fit` and is kept for older callers.
type Scored = Breed & { score: number; fit: number; asked: boolean };
export interface MatchResult {
  matches: Scored[];
  wildcard: Scored | null;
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

// Scoring scale: all breed fields are 1-5.
// ----- Shared answer→scale mappings (single source of truth for scoring AND explainMatch) -----
// Space — breed.space: 1=needs lots of outdoor space, 5=fine in apartment.
const SPACE_SCORES: Record<string, number> = {
  apartment: 5,
  'house-no-yard': 4,
  'house-yard': 2,
  rural: 1,
};
// Experience — breed.experience_level: 1=beginner, 5=expert needed.
const EXP_SCORES: Record<string, number> = { first: 1, some: 3, seasoned: 5 };
// Size — breed.size_preference: 1=tiny, 5=very large.
const SIZE_RANGES: Record<string, [number, number]> = {
  small: [1, 2],
  medium: [2, 4],
  large: [3, 5],
  any: [1, 5],
};
// 0-100 slider (activity, grooming) → 1-5 breed scale.
const sliderToScale = (v: number) => Math.max(1, Math.min(5, Math.round((v * 4) / 100) + 1));

// Max possible score = 20 + 10 + 15 + 10 + 15 + 10 + 10 + 10 = 100
function scoreBreed(breed: Breed, answers: QuizAnswers): number {
  let score = 0;

  // Activity (20 pts) — 0-100 slider → 1-5 breed scale
  const userActivity = sliderToScale(answers.activity);
  const activityDiff = Math.abs(breed.activity_level - userActivity);
  score += (1 - activityDiff / 4) * 20;

  // Lifestyle (10 pts) — same axis; captures overall active/homebody temperament
  const lifestyleDiff = Math.abs(breed.lifestyle - userActivity);
  score += (1 - lifestyleDiff / 4) * 10;

  // Space (15 pts)
  const userSpace = SPACE_SCORES[answers.space] ?? 3;
  const spaceDiff = Math.abs(breed.space - userSpace);
  score += (1 - spaceDiff / 4) * 15;

  // Grooming (10 pts) — 0-100 slider → 1-5 breed scale
  const userGrooming = sliderToScale(answers.grooming);
  const groomingDiff = Math.abs(breed.grooming - userGrooming);
  score += (1 - groomingDiff / 4) * 10;

  // Experience (15 pts)
  const userExp = EXP_SCORES[answers.experience] ?? 1;
  const expDiff = Math.abs(breed.experience_level - userExp);
  score += (1 - expDiff / 4) * 15;

  // Size preference (10 pts)
  const [minS, maxS] = SIZE_RANGES[answers.size] ?? [1, 5];
  if (breed.size_preference >= minS && breed.size_preference <= maxS) {
    score += 10;
  } else {
    const sizeDiff = Math.min(
      Math.abs(breed.size_preference - minS),
      Math.abs(breed.size_preference - maxS)
    );
    score += Math.max(0, (1 - sizeDiff / 4) * 10);
  }

  // Kids compatibility (10 pts) — weighted by how important kids are (slider)
  const kidsImportance = answers.kids / 100;
  score += breed.good_with_kids * kidsImportance * 2; // max: 5 × 1 × 2 = 10

  // Household type bonus (10 pts)
  if (answers.who === 'family' && breed.good_with_kids >= 4) {
    score += 10;
  } else if (answers.who === 'family') {
    score += breed.good_with_kids * 2; // partial credit, max 10
  } else {
    score += 5; // couple/solo get a flat neutral bonus
  }

  return Math.round(score);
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

// Builds the "why this matched you" content. Reuses the SAME scale mappings as
// scoreBreed, and only surfaces an axis as a "reason" when the breed actually
// aligns with the user's answer (diff ≤ 1, or in-range for size) — so a reason
// is never a claim the matching engine wouldn't itself make.
export function explainMatch(breed: Breed, answers: QuizAnswers): MatchExplanation {
  const blurb =
    answers.who === 'couple' ? breed.why_it_fits.couple :
    answers.who === 'solo' ? breed.why_it_fits.solo :
    breed.why_it_fits.family;

  const candidates: { diff: number; text: string }[] = [];

  // Activity
  const ua = sliderToScale(answers.activity);
  const aDiff = Math.abs(breed.activity_level - ua);
  if (aDiff <= 1) candidates.push({ diff: aDiff, text: `Energy level fits your ${ACTIVITY_LABEL[ua]} household.` });

  // Space
  if (answers.space in SPACE_SCORES) {
    const sDiff = Math.abs(breed.space - SPACE_SCORES[answers.space]);
    if (sDiff <= 1) candidates.push({ diff: sDiff, text: `Well-suited to your ${SPACE_LABEL[answers.space]}.` });
  }

  // Grooming
  const ug = sliderToScale(answers.grooming);
  const gDiff = Math.abs(breed.grooming - ug);
  if (gDiff <= 1) candidates.push({ diff: gDiff, text: `Grooming needs line up with the ${GROOMING_LABEL[ug]} upkeep you picked.` });

  // Experience
  if (answers.experience in EXP_SCORES) {
    const eDiff = Math.abs(breed.experience_level - EXP_SCORES[answers.experience]);
    if (eDiff <= 1) {
      const text =
        answers.experience === 'first' ? 'Beginner-friendly — a solid pick for a first-time owner.' :
        answers.experience === 'seasoned' ? 'Rewarding for an experienced owner like you.' :
        'A good fit for your level of dog experience.';
      candidates.push({ diff: eDiff, text });
    }
  }

  // Size
  if (answers.size !== 'any' && answers.size in SIZE_RANGES) {
    const [minS, maxS] = SIZE_RANGES[answers.size];
    if (breed.size_preference >= minS && breed.size_preference <= maxS) {
      candidates.push({ diff: 0, text: `Lands right in your preferred ${SIZE_LABEL[answers.size]} size range.` });
    }
  }

  // Kids — only when the user said it matters and the breed is genuinely strong with kids
  if (answers.kids >= 60 && breed.good_with_kids >= 4) {
    candidates.push({ diff: 5 - breed.good_with_kids, text: 'Known for being great with kids — which you told us matters.' });
  }

  candidates.sort((a, b) => a.diff - b.diff);
  return { blurb, reasons: candidates.slice(0, 3).map((c) => c.text) };
}

export function runMatchingEngine(answers: QuizAnswers): MatchResult {
  const breeds = breedsData as Breed[];
  const namedInputs = [answers.q1_breed1, answers.q1_breed2].filter(s => s && s.trim().length > 1);
  const askedIds = new Set(namedInputs.map((inp) => bestBreedFor(inp, breeds)?.id).filter(Boolean));
  const scored: Scored[] = breeds.map((b) => {
    const fit = Math.max(0, Math.min(100, scoreBreed(b, answers)));
    const asked = askedIds.has(b.id);
    return { ...b, score: fit, fit, asked };
  });
  // Stable sort by real fit, highest first (approved by Chuck 2026-12-14; the
  // old +60 boost forced a named breed to #1 even above higher scores).
  scored.sort((a, b) => b.fit - a.fit);
  // Asked-about breeds always stay in the top 3. One that would fall out takes
  // the lowest spot; the rest of the top 3 still sorts by score above it.
  // (Question 1 takes at most two breeds, so both always fit.)
  const askedAll = scored.filter((b) => b.asked).slice(0, 2);
  const askedOut = askedAll.filter((b) => scored.indexOf(b) >= 3);
  const head = scored.slice(0, 3);
  for (let i = head.length - 1, drop = askedOut.length; i >= 0 && drop > 0; i--) {
    if (!head[i].asked) { head.splice(i, 1); drop--; }
  }
  const top3 = [...head, ...askedOut];
  const top3Ids = new Set(top3.map((b) => b.id));
  const wildcard = scored.find((b) => !top3Ids.has(b.id) && b.wildcard_eligible) || null;
  return { matches: top3, wildcard };
}

// Result link format: base64 JSON
//   [id1, id2, id3, wildcardId, [fit1, fit2, fit3, wildcardFit], [askedId, ...]]
// The 5th element (fit scores) was added 2026-12-14 (batch 1); older links have
// only 4 elements and decode with `fits: null`, so the page hides the percentage
// rather than showing a made-up number. The 6th element (ids of the breeds the
// visitor asked about) was added in batch 2; links without it show no badge.
export function encodeResults(
  matchIds: string[],
  wildcardId: string | null,
  fits?: (number | null)[],
  askedIds?: string[],
): string {
  const arr: unknown[] = [...matchIds, wildcardId];
  if (fits) arr.push(fits);
  if (fits && askedIds && askedIds.length) arr.push(askedIds);
  return btoa(JSON.stringify(arr));
}

const cleanFit = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null;

export function decodeResults(hash: string): {
  matchIds: string[];
  wildcardId: string | null;
  fits: { matches: (number | null)[]; wildcard: number | null } | null;
  askedIds: string[];
} {
  try {
    const arr = JSON.parse(atob(hash)) as unknown[];
    const raw = Array.isArray(arr[4]) ? (arr[4] as unknown[]) : null;
    const asked = Array.isArray(arr[5]) ? (arr[5] as unknown[]).filter((x): x is string => typeof x === 'string') : [];
    return {
      matchIds: arr.slice(0, 3) as string[],
      wildcardId: (arr[3] as string | null) ?? null,
      fits: raw ? { matches: raw.slice(0, 3).map(cleanFit), wildcard: cleanFit(raw[3]) } : null,
      askedIds: asked,
    };
  } catch {
    return { matchIds: [], wildcardId: null, fits: null, askedIds: [] };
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
