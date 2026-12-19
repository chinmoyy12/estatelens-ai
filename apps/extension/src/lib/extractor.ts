import type { AreaUnit, PropertyType } from '@estatelens/shared-types';

export interface ExtractedListing {
  detected: boolean;
  confidence: 'high' | 'medium' | 'low';
  adapterName: string;
  sourceUrl: string;
  title: string;
  country: string;
  state: string;
  city: string;
  locality: string;
  postalCode: string;
  propertyType: PropertyType;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  areaUnit: AreaUnit;
  listedPriceText: string;
  latitude: number | null;
  longitude: number | null;
}

const PROPERTY_SCHEMA_TYPES = new Set([
  'singlefamilyresidence',
  'apartment',
  'house',
  'residence',
  'realestatelisting',
  'accommodation',
  'place',
]);

function mapSchemaTypeToPropertyType(raw: string): PropertyType {
  const low = raw.toLowerCase();
  if (low.includes('apartment') || low.includes('condo') || low.includes('flat')) return 'apartment';
  if (low.includes('villa')) return 'villa';
  if (low.includes('land') || low.includes('plot')) return 'residential_plot';
  if (low.includes('singlefamily') || low.includes('house') || low.includes('townhouse')) {
    return 'independent_house';
  }
  return 'apartment';
}

function parseJsonLdNodes(doc: Document): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
  scripts.forEach((el) => {
    try {
      const parsed = JSON.parse(el.textContent || '{}');
      const pushNode = (item: unknown) => {
        if (!item || typeof item !== 'object') return;
        const obj = item as Record<string, unknown>;
        if (Array.isArray(obj['@graph'])) {
          (obj['@graph'] as unknown[]).forEach(pushNode);
        } else {
          nodes.push(obj);
        }
      };
      if (Array.isArray(parsed)) parsed.forEach(pushNode);
      else pushNode(parsed);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  });
  return nodes;
}

export function extractListingFromDocument(doc: Document, pageUrl: string): ExtractedListing {
  const host = (() => {
    try {
      return new URL(pageUrl).hostname.toLowerCase();
    } catch {
      return '';
    }
  })();

  const ogTitle =
    doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || doc.title || '';

  const result: ExtractedListing = {
    detected: false,
    confidence: 'low',
    adapterName: 'Generic Semantic Extractor',
    sourceUrl: pageUrl,
    title: ogTitle.trim(),
    country: '',
    state: '',
    city: '',
    locality: '',
    postalCode: '',
    propertyType: 'apartment',
    bedrooms: null,
    bathrooms: null,
    area: null,
    areaUnit: 'sqft',
    listedPriceText: '',
    latitude: null,
    longitude: null,
  };

  // 1. Inspect Schema.org JSON-LD (highest fidelity, zero-scraping-bypass standard metadata)
  const nodes = parseJsonLdNodes(doc);
  for (const node of nodes) {
    const rawType = String(node['@type'] || '').toLowerCase();
    if (PROPERTY_SCHEMA_TYPES.has(rawType)) {
      result.detected = true;
      result.confidence = 'high';
      result.adapterName = host ? `Schema.org (${host})` : 'Schema.org JSON-LD';
      result.propertyType = mapSchemaTypeToPropertyType(rawType);

      if (typeof node.name === 'string' && node.name.trim()) {
        result.title = node.name.trim();
      }
      if (typeof node.numberOfBedrooms === 'number') {
        result.bedrooms = node.numberOfBedrooms;
      } else if (typeof node.numberOfRooms === 'number') {
        result.bedrooms = node.numberOfRooms;
      }
      if (typeof node.numberOfBathroomsTotal === 'number') {
        result.bathrooms = node.numberOfBathroomsTotal;
      }

      const floorSize = node.floorSize as Record<string, unknown> | undefined;
      if (floorSize && typeof floorSize.value === 'number') {
        result.area = floorSize.value;
        const unitCode = String(floorSize.unitCode || floorSize.unitText || '').toLowerCase();
        result.areaUnit = unitCode.includes('mtk') || unitCode.includes('sqm') || unitCode.includes('m2') ? 'sqm' : 'sqft';
      }

      const addr = node.address as Record<string, unknown> | undefined;
      if (addr) {
        result.city = String(addr.addressLocality || result.city || '');
        result.state = String(addr.addressRegion || result.state || '');
        result.country = String(addr.addressCountry || result.country || '');
        result.postalCode = String(addr.postalCode || result.postalCode || '');
        result.locality = String(addr.streetAddress || addr.addressLocality || result.locality || '');
      }

      const geo = node.geo as Record<string, unknown> | undefined;
      if (geo && geo.latitude != null && geo.longitude != null) {
        result.latitude = Number(geo.latitude);
        result.longitude = Number(geo.longitude);
      }

      const offers = node.offers as Record<string, unknown> | undefined;
      if (offers && offers.price != null) {
        result.listedPriceText = `${offers.priceCurrency || ''} ${offers.price}`.trim();
      }
      break;
    }
  }

  // 2. Fallback to microdata [itemprop] and visible semantic text patterns
  if (!result.detected) {
    const bodyText = (doc.body?.innerText || '').slice(0, 12000);
    const bedMatch = bodyText.match(/(\d+)\s*(?:bed|beds|bedroom|bedrooms|bhk|br)\b/i);
    const bathMatch = bodyText.match(/(\d+(?:\.\d+)?)\s*(?:bath|baths|bathroom|bathrooms)\b/i);
    const sqftMatch = bodyText.match(/([\d,]{3,7})\s*(?:sq\.?\s*ft|sqft|square\s*feet)\b/i);
    const sqmMatch = bodyText.match(/([\d,]{2,6})\s*(?:sq\.?\s*m|sqm|m²|m2)\b/i);

    if (bedMatch) result.bedrooms = Number(bedMatch[1]);
    if (bathMatch) result.bathrooms = Number(bathMatch[1]);
    if (sqftMatch) {
      result.area = Number(sqftMatch[1].replace(/,/g, ''));
      result.areaUnit = 'sqft';
    } else if (sqmMatch) {
      result.area = Number(sqmMatch[1].replace(/,/g, ''));
      result.areaUnit = 'sqm';
    }

    const signals = [bedMatch, bathMatch, sqftMatch || sqmMatch].filter(Boolean).length;
    if (signals >= 2) {
      result.detected = true;
      result.confidence = 'medium';
      result.adapterName = 'Semantic Listing Heuristic';
    }
  }

  return result;
}
