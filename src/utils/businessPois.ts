import { MapBusinessPoi } from '../types/transit';

const POI_CACHE = new Map<string, MapBusinessPoi[]>();
const MAX_POIS_PER_VIEW = 95;

const AMENITY_LABELS: Record<string, string> = {
  pharmacy: 'Farmacia',
  restaurant: 'Restaurante',
  fast_food: 'Comida',
  cafe: 'Cafetería',
  bank: 'Banco',
  atm: 'Cajero',
  hospital: 'Hospital',
  clinic: 'Clínica',
  doctors: 'Consultorio',
  fuel: 'Gasolinera',
  school: 'Escuela',
  university: 'Universidad',
  marketplace: 'Mercado',
  post_office: 'Correos',
  police: 'Seguridad',
  townhall: 'Gobierno',
};

const SHOP_LABELS: Record<string, string> = {
  supermarket: 'Supermercado',
  convenience: 'Tienda / Súper',
  bakery: 'Panadería',
  butcher: 'Carnicería',
  chemist: 'Farmacia',
  hardware: 'Ferretería',
  clothes: 'Ropa',
  mall: 'Plaza comercial',
  department_store: 'Tienda departamental',
  electronics: 'Electrónica',
  optician: 'Óptica',
  hairdresser: 'Estética',
  books: 'Papelería / Libros',
  stationery: 'Papelería',
  car_repair: 'Taller',
};

function labelForTags(tags: Record<string, string | undefined>): {
  category: string;
  label: string;
} {
  const amenity = tags.amenity;
  if (amenity && AMENITY_LABELS[amenity]) {
    return { category: amenity, label: AMENITY_LABELS[amenity] };
  }
  const shop = tags.shop;
  if (shop && SHOP_LABELS[shop]) {
    return { category: shop, label: SHOP_LABELS[shop] };
  }
  if (shop) return { category: shop, label: 'Comercio' };
  if (tags.tourism === 'hotel') return { category: 'hotel', label: 'Hotel' };
  return { category: 'poi', label: 'Negocio' };
}

function quantizeBounds(
  south: number,
  west: number,
  north: number,
  east: number
): { s: number; w: number; n: number; e: number; key: string } {
  const step = 0.008;
  const s = Math.floor(south / step) * step;
  const w = Math.floor(west / step) * step;
  const n = Math.ceil(north / step) * step;
  const e = Math.ceil(east / step) * step;
  return {
    s,
    w,
    n,
    e,
    key: `${s.toFixed(3)},${w.toFixed(3)},${n.toFixed(3)},${e.toFixed(3)}`,
  };
}

/**
 * Fetches real named businesses & key civic POIs from OpenStreetMap Overpass API
 * so local businesses stay visible across every Leaflet basemap (even Voyager & Satélite).
 */
export async function fetchNearbyBusinesses(
  bounds: { south: number; west: number; north: number; east: number },
  signal?: AbortSignal
): Promise<MapBusinessPoi[]> {
  const q = quantizeBounds(bounds.south, bounds.west, bounds.north, bounds.east);
  const cached = POI_CACHE.get(q.key);
  if (cached) return cached;

  // Guard against overly huge viewport queries
  if (q.n - q.s > 0.06 || q.e - q.w > 0.06) {
    return [];
  }

  const query = `[out:json][timeout:6];(
    node["name"]["shop"](${q.s},${q.w},${q.n},${q.e});
    node["name"]["amenity"~"^(pharmacy|restaurant|fast_food|cafe|bank|hospital|clinic|doctors|fuel|school|university|marketplace|townhall)$"](${q.s},${q.w},${q.n},${q.e});
    node["name"]["tourism"="hotel"](${q.s},${q.w},${q.n},${q.e});
  );out body ${MAX_POIS_PER_VIEW};`;

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `data=${encodeURIComponent(query)}`,
      signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      elements?: Array<{
        id: number;
        lat?: number;
        lon?: number;
        tags?: Record<string, string | undefined>;
      }>;
    };

    const items: MapBusinessPoi[] = [];
    for (const el of data.elements ?? []) {
      const name = el.tags?.name?.trim();
      if (!name || typeof el.lat !== 'number' || typeof el.lon !== 'number') continue;
      const meta = labelForTags(el.tags ?? {});
      items.push({
        id: `osm-${el.id}`,
        name,
        category: meta.category,
        label: meta.label,
        lat: el.lat,
        lng: el.lon,
      });
    }

    POI_CACHE.set(q.key, items);
    return items;
  } catch {
    return [];
  }
}
