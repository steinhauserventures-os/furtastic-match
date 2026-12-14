import { ShoppingBag } from './CustomIcons';
import Icon from './Icon';
import { trackEvent } from '../lib/analytics';

interface GearResourcesProps {
  breedName: string;
}

// Nexbie removed 2026-12-14: its portrait product is gone (404) and the shop
// no longer sells pet portraits at all.
const AMAZON_TAG = 'furtasticmatc-20';
const AMAZON_AFFILIATE_URL = `https://www.amazon.com/s?k=new+puppy+essentials&tag=${AMAZON_TAG}`;

// "Gear & Resources" — optional affiliate extras, deliberately placed at the very
// bottom of the results page (below breed matches, email capture, and the breeder
// connection) so monetization never leads. DES-06 trust-first results, 2026-06-22.
// Consolidates the Embark DNA + portrait affiliates that previously rendered inline
// on every MatchCard (same destination repeated) into one neutral, labeled block.
export default function GearResources({ breedName }: GearResourcesProps) {
  const pagePath = () => (typeof window !== 'undefined' ? window.location.pathname : '');
  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '18px', padding: '24px' }}>
      <div style={{ color: 'var(--text-muted)', textTransform: 'uppercase', fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', marginBottom: '4px' }}>
        Gear &amp; Resources for {breedName} owners
      </div>
      <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '0 0 16px' }}>
        Optional extras for when your new dog comes home. These are affiliate links — we may earn a small commission at no cost to you.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {/* Amazon Associates — new puppy essentials */}
        <a
          href={AMAZON_AFFILIATE_URL}
          target="_blank"
          rel="nofollow sponsored noopener noreferrer"
          className="affiliate-row"
          style={{ textDecoration: 'none' }}
          // One event per click, to GA and PostHog (it used to log twice in PostHog).
          onClick={() => trackEvent('affiliate_click', { program: 'amazon_associates', cta: 'amazon_essentials', destination: AMAZON_AFFILIATE_URL, page: pagePath(), breed: breedName })}
        >
          <div className="affiliate-row-icon">
            <Icon icon={ShoppingBag} size={20} color="#fff" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.3 }}>
              New puppy essentials
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: 2 }}>
              Top-rated gear for your first dog · ships fast
            </div>
          </div>
          <span className="affiliate-row-cta">Shop Amazon →</span>
        </a>
      </div>
    </div>
  );
}
