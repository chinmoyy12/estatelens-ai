import { describe, expect, it } from 'vitest';
import { extractListingFromDocument } from '../lib/extractor';

describe('Extension Schema.org & Semantic Listing Extractor', () => {
  it('extracts property details from Schema.org JSON-LD', () => {
    document.body.innerHTML = `
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Apartment",
        "name": "Sunny 2BR Condo in Williamsburg",
        "numberOfBedrooms": 2,
        "numberOfBathroomsTotal": 2,
        "floorSize": { "@type": "QuantitativeValue", "value": 1150, "unitCode": "FTK" },
        "address": {
          "@type": "PostalAddress",
          "streetAddress": "Williamsburg",
          "addressLocality": "New York",
          "addressRegion": "NY",
          "addressCountry": "USA",
          "postalCode": "11211"
        },
        "offers": { "@type": "Offer", "price": 1250000, "priceCurrency": "USD" }
      }
      </script>
    `;
    const extracted = extractListingFromDocument(document, 'https://example-listings.test/ny/123');
    expect(extracted.detected).toBe(true);
    expect(extracted.confidence).toBe('high');
    expect(extracted.city).toBe('New York');
    expect(extracted.locality).toBe('Williamsburg');
    expect(extracted.bedrooms).toBe(2);
    expect(extracted.area).toBe(1150);
    expect(extracted.areaUnit).toBe('sqft');
  });

  it('falls back cleanly on non-listing pages', () => {
    document.body.innerHTML = '<main><h1>Welcome to a regular blog article</h1><p>No real estate here.</p></main>';
    const extracted = extractListingFromDocument(document, 'https://blog.example.com/post');
    expect(extracted.detected).toBe(false);
    expect(extracted.confidence).toBe('low');
  });
});
