import { useState, useEffect, Fragment } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PartyPopper, Share2, Link2 } from '../components/CustomIcons';
import { FaFacebook, FaReddit } from 'react-icons/fa';
import Nav from '../components/Nav';
import Footer from '../components/Footer';
import AdZone from '../components/AdZone';
import EmailCapture from '../components/EmailCapture';
import GearResources from '../components/GearResources';
import InsuranceCTA from '../components/InsuranceCTA';
import MatchCard from '../components/MatchCard';
import SponsorCard from '../components/SponsorCard';
import BreedImage from '../components/BreedImage';
import Icon from '../components/Icon';
import { trackEvent } from '../lib/analytics';
import { decodeResults, getBreedById, warningText, TOY_CAUTION_TEXT, Breed, QuizAnswers, Allergy, WarningCode } from '../lib/matchingEngine';

// Shown above the matches for a mild or real allergy. Word for word from the
// matching-method spec (fm-matching-method-v2.md); the results email carries the same note.
const ALLERGY_NOTE = 'No dog breed is truly allergy-free. Studies found allergy levels vary more from dog to dog than from breed to breed. These matches lean toward lower-shedding dogs, which some allergy sufferers find easier. Before you commit, talk to an allergist and spend real time with the specific dog, or foster first.';

export default function Results() {
  const [searchParams] = useSearchParams();
  const [matches, setMatches] = useState<Breed[]>([]);
  const [wildcard, setWildcard] = useState<Breed | null>(null);
  // Real fit scores from the result link (null on links made before 2026-12-14).
  const [askedIds, setAskedIds] = useState<string[]>([]);
  const [fits, setFits] = useState<{ matches: (number | null)[]; wildcard: number | null } | null>(null);
  // Quiz v2 (2026-12-15): carried in the result link; old links read as none / not loosened.
  const [allergy, setAllergy] = useState<Allergy>('none');
  const [relaxed, setRelaxed] = useState(false);
  const [warnings, setWarnings] = useState<Record<string, WarningCode>>({});
  const [toyIds, setToyIds] = useState<string[]>([]);
  // T1: matches reveal immediately after the loader — no manual reveal wall.
  // Kept as state (true) so the existing `revealed ? fadeInUp : 'none'` card
  // stagger animations still fire from mount.
  const [revealed] = useState(true);
  // Quiz answers (from sessionStorage) power the per-card "why this matched you" block.
  // Null on a shared link / new device — cards fall back to non-personalized copy.
  const [answers, setAnswers] = useState<QuizAnswers | null>(null);

  useEffect(() => {
    // Results is a personalized, query-param page (?r=...): every quiz outcome is
    // a crawlable near-duplicate, so flag it noindex — but keep `follow` so link
    // equity still flows to /learn, breed profiles, etc. The base shell ships
    // `index, follow`, so update that tag in place (rather than append a second,
    // conflicting robots meta) and restore it on unmount for SPA nav back to
    // indexable routes.
    const robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const prevRobots = robotsMeta?.content ?? null;
    let injectedRobots: HTMLMetaElement | null = null;
    if (robotsMeta) {
      robotsMeta.content = 'noindex, follow';
    } else {
      injectedRobots = document.createElement('meta');
      injectedRobots.name = 'robots';
      injectedRobots.content = 'noindex, follow';
      document.head.appendChild(injectedRobots);
    }

    trackEvent('quiz_complete_view');

    const hash = searchParams.get('r');

    // Only use stored answers if they belong to THIS result (hash match), so
    // personalization never bleeds onto a shared link opened in the same tab.
    try {
      const raw = sessionStorage.getItem('fm_quiz_answers');
      if (raw) {
        const stored = JSON.parse(raw) as { hash: string; answers: QuizAnswers };
        if (stored.hash === hash) setAnswers(stored.answers);
      }
    } catch {
      // unparseable / unavailable — leave answers null, cards degrade gracefully
    }

    if (hash) {
      const decoded = decodeResults(hash);
      const { matchIds, wildcardId, fits: decodedFits, askedIds: decodedAsked } = decoded;
      setFits(decodedFits);
      setAllergy(decoded.allergy);
      setRelaxed(decoded.relaxed);
      setWarnings(decoded.warnings);
      setToyIds(decoded.toyCaution);
      setAskedIds(decodedAsked);
      const m = matchIds.map(id => getBreedById(id)).filter(Boolean) as Breed[];
      setMatches(m);
      if (wildcardId) {
        setWildcard(getBreedById(wildcardId) || null);
      }
    }

    return () => {
      if (injectedRobots) {
        document.head.removeChild(injectedRobots);
      } else if (robotsMeta) {
        if (prevRobots !== null) robotsMeta.content = prevRobots;
        else robotsMeta.removeAttribute('content');
      }
    };
  }, [searchParams]);

  if (matches.length === 0) return null;

  const handleShare = (method: string) => {
    trackEvent('share_click', { method });
    const url = `${window.location.origin}${window.location.pathname}?r=${searchParams.get('r')}`;
    
    if (method === 'native' && navigator.share) {
      navigator.share({
        title: 'My FurtasticMatch Results',
        text: 'I just found my perfect dog breeds! Take the 3-minute quiz.',
        url
      }).catch(console.error);
    } else if (method === 'facebook') {
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`${url}&utm_source=share&utm_medium=facebook&utm_campaign=organic_share`)}`, '_blank');
    } else if (method === 'reddit') {
      navigator.clipboard.writeText(`Just took this dog breed quiz and got ${matches.map(m => m.name).join(', ')}.\n\nTake it here: ${url}`);
      alert('Copied format for Reddit!');
    } else if (method === 'copy') {
      navigator.clipboard.writeText(`${url}&utm_source=share&utm_medium=social&utm_campaign=organic_share`);
      alert('Link copied!');
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>

      <Nav />

      <main style={{ flex: 1, maxWidth: '1200px', margin: '0 auto', width: '100%', padding: '40px 24px', display: 'grid', gridTemplateColumns: '1fr auto', gap: '48px', minWidth: 0 }} className="results-grid">
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', minWidth: 0, overflow: 'hidden' }}>
          <div>
            <div style={{ color: 'var(--cta-text)', fontFamily: 'var(--font-body)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', fontSize: '12px', marginBottom: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}><Icon icon={PartyPopper} size={14} /> Your personalized matches</div>
            <h1 style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '36px', marginBottom: '8px' }}>{relaxed ? 'Here are your closest fits' : 'Here are your perfect breeds'}</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '16px' }}>Based on your lifestyle, space, and family</p>
          </div>

          {allergy !== 'none' && (
            <div data-testid="allergy-note" style={{ background: 'var(--bg-card)', padding: '24px', borderRadius: '18px', border: '2px solid var(--border)' }}>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.6 }}>
                <strong style={{ color: 'var(--text-primary)' }}>About allergies:</strong> {ALLERGY_NOTE}
              </p>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', marginTop: '16px' }}>
            {matches.map((breed, i) => (
              <Fragment key={breed.id}>
                <MatchCard
                  breed={breed}
                  rank={i}
                  fitPercent={fits?.matches[i] ?? null}
                  askedAbout={askedIds.includes(breed.id)}
                  warning={askedIds.includes(breed.id) && warnings[breed.id] ? warningText(breed, warnings[breed.id]) : null}
                  toyCaution={toyIds.includes(breed.id) ? TOY_CAUTION_TEXT : null}
                  revealed={revealed}
                  animationDelayMs={i * 400 + 100}
                  answers={answers}
                />
                {i === 0 && (
                  <>
                    <AdZone width={300} height={250} id="ADSENSE UNIT 3" mobileOnly />
                    <SponsorCard topBreedSlug={breed.slug} />
                    <InsuranceCTA breedName={breed.name} />
                    <GearResources breedName={breed.name} />
                  </>
                )}
              </Fragment>
            ))}

            {wildcard && (
              <MatchCard
                breed={wildcard}
                isWildcard
                fitPercent={fits?.wildcard ?? null}
                toyCaution={toyIds.includes(wildcard.id) ? TOY_CAUTION_TEXT : null}
                revealed={revealed}
                animationDelayMs={1400}
                answers={answers}
              />
            )}

            <p data-testid="meet-the-dog" style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.6, textAlign: 'center', margin: 0 }}>
              Breed is a starting point — every dog is an individual. Meet the dog before you decide.
            </p>

            <AdZone width={728} height={90} id="ADSENSE UNIT 5" desktopOnly />
          </div>

          <div style={{ animation: revealed ? `fadeInUp 0.5s ease both 1900ms` : 'none' }}>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic', textAlign: 'center', marginTop: '32px' }}>
              FurtasticMatch earns a commission on some links, including as an Amazon Associate, at no extra cost to you. Our breeder links are not affiliate links.
            </p>
            <EmailCapture mode="results" />
          </div>

          <div style={{ animation: revealed ? `fadeInUp 0.5s ease both 2100ms` : 'none', background: 'var(--bg-card)', padding: '24px', borderRadius: '18px', border: '2px solid var(--border)' }}>
            <div style={{ color: 'var(--text-muted)', textTransform: 'uppercase', fontSize: '11px', fontWeight: 700, marginBottom: '16px' }}>Share your results</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <button className="btn-primary" style={{ gridColumn: '1 / -1', padding: '12px', justifyContent: 'center' }} onClick={() => handleShare('native')}><Icon icon={Share2} size={16} /> Share Results</button>
              <button className="btn-outline" style={{ padding: '12px', fontSize: '14px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }} onClick={() => handleShare('facebook')}><FaFacebook size={16} /> Facebook</button>
              <button className="btn-outline" style={{ padding: '12px', fontSize: '14px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }} onClick={() => handleShare('reddit')}><FaReddit size={16} /> Reddit</button>
              <button className="btn-outline" style={{ gridColumn: '1 / -1', padding: '12px', fontSize: '14px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }} onClick={() => handleShare('copy')}><Icon icon={Link2} size={16} /> Copy Link</button>
            </div>
          </div>

          {/* T5: mobile-only breed explorer — the desktop sidebar below is
              `hidden md:flex`, so phones (majority of quiz traffic) got no
              breed-browse block. Mirrors the sidebar items at <768px. */}
          <div className="md:hidden" style={{ animation: revealed ? `fadeInUp 0.5s ease both 2300ms` : 'none', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '12px', padding: '14px' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '10px' }}>
              Explore your matches
            </div>
            {(() => {
              const explorerBreeds = [...matches, ...(wildcard ? [wildcard] : [])];
              return explorerBreeds.map((breed, idx) => (
                <a
                  key={breed.id}
                  href={`/breeds/${breed.slug}`}
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderBottom: idx < explorerBreeds.length - 1 ? '1px solid var(--border)' : 'none', textDecoration: 'none' }}
                >
                  <BreedImage slug={breed.slug} emoji={breed.emoji} size={36} circular />
                  <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>{breed.name} breeders</div>
                  <span style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--cta-text)', fontWeight: 600, flexShrink: 0 }}>Browse →</span>
                </a>
              ));
            })()}
          </div>

        </div>

        {/* Generic "Are you a breeder?" sidebar widget removed — the per-card,
            breed-specific BreederIntentCTA is stronger. AdZone slot retained. */}
        <div className="hidden md:flex flex-col gap-6" style={{ width: '300px', position: 'sticky', top: '100px', alignSelf: 'start' }}>
          <AdZone width={300} height={250} id="ADSENSE UNIT 4" desktopOnly />
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '12px', padding: '14px' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '10px' }}>
              Explore your matches
            </div>
            {(() => {
              const sidebarBreeds = [...matches, ...(wildcard ? [wildcard] : [])];
              return sidebarBreeds.map((breed, idx) => (
                <a
                  key={breed.id}
                  href={`/breeds/${breed.slug}`}
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 0', borderBottom: idx < sidebarBreeds.length - 1 ? '1px solid var(--border)' : 'none', textDecoration: 'none' }}
                >
                  <BreedImage slug={breed.slug} emoji={breed.emoji} size={36} circular />
                  <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-primary)' }}>{breed.name} breeders</div>
                  <span style={{ marginLeft: 'auto', fontSize: '11px', color: 'var(--cta-text)', fontWeight: 500, flexShrink: 0 }}>Browse →</span>
                </a>
              ));
            })()}
          </div>
        </div>

      </main>

      <AdZone width={320} height={50} id="ADSENSE UNIT 6" mobileOnly />

      <Footer />
      <style>{`
        @keyframes fadeInUp { from { opacity: 0; transform: translateY(30px); } to { opacity: 1; transform: translateY(0); } }
        @media (max-width: 768px) { .results-grid { grid-template-columns: 1fr !important; } }
      `}</style>
    </div>
  );
}
