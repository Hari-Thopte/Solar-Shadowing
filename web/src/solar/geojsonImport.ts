import { Obstacle } from '../types/solar';

const EARTH_RADIUS_M = 6371000;

function latLonToLocalXZ(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number,
): [number, number] {
  const latRad = (originLat * Math.PI) / 180;
  const dx = (((lon - originLon) * Math.PI) / 180) * EARTH_RADIUS_M * Math.cos(latRad);
  const dz = -(((lat - originLat) * Math.PI) / 180) * EARTH_RADIUS_M;
  return [dx, dz];
}

function parseHeight(props: Record<string, unknown>, defaultHeight: number): number {
  if (props.height != null) {
    const cleaned = String(props.height).toLowerCase().replace('m', '').trim();
    const val = Number(cleaned);
    if (Number.isFinite(val) && val > 0) return val;
  }
  const levels = props['building:levels'] ?? props.levels;
  if (levels != null) {
    const val = Number(levels) * 3.2;
    if (Number.isFinite(val) && val > 0) return val;
  }
  return defaultHeight;
}

export function obstaclesFromGeoJson(
  geojson: { features?: Array<{ properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }> },
  originLat: number,
  originLon: number,
  defaultHeight = 8.0,
  maxDistanceM = 120.0,
): Obstacle[] {
  const features = geojson.features ?? [];
  const obstacles: Obstacle[] = [];

  features.forEach((feat, idx) => {
    const geom = feat.geometry;
    if (!geom || !geom.coordinates) return;
    const props = feat.properties ?? {};
    let rings: number[][][] = [];
    if (geom.type === 'Polygon') {
      const coords = geom.coordinates as number[][][];
      if (coords[0]) rings = [coords[0]];
    } else if (geom.type === 'MultiPolygon') {
      const coords = geom.coordinates as number[][][][];
      rings = coords.map((p) => p[0]).filter(Boolean);
    }
    if (rings.length === 0) return;

    const height = parseHeight(props, defaultHeight);
    let name = String(props.name || props.building || `OSM Building ${idx + 1}`);
    if (name === 'yes') name = `OSM Building ${idx + 1}`;

    rings.forEach((ring, rIdx) => {
      if (ring.length < 3) return;
      const pts = ring.map((pt) => latLonToLocalXZ(pt[1], pt[0], originLat, originLon));
      const xs = pts.map((p) => p[0]);
      const zs = pts.map((p) => p[1]);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minZ = Math.min(...zs);
      const maxZ = Math.max(...zs);
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      if (Math.hypot(cx, cz) > maxDistanceM) return;

      obstacles.push({
        id: `geo-${idx}-${rIdx}`,
        name,
        kind: 'box',
        x: Number(cx.toFixed(2)),
        z: Number(cz.toFixed(2)),
        width: Number(Math.max(1, maxX - minX).toFixed(2)),
        depth: Number(Math.max(1, maxZ - minZ).toFixed(2)),
        height: Number(height.toFixed(2)),
        y_base: 0,
      });
    });
  });

  return obstacles;
}
