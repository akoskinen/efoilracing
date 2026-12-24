// Where bakeTown.mjs gets a town from. Each source gives, for a venue:
//   ground(x, y), surface(x, y)   heights in metres, NaN where it has none
//   outlines                      [{ rings: [[lng, lat], …][], church }]
//   photo(name, grid)             a square aerial JPG, north up
//   sea                           where its heights put the water, metres
// x and y are metres east and north of the venue, as in trackSchema.js.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spanOf } from '../townFile.js';

const M = 111320;
const R = 2048;
const usable = v => (v > -20 && v < 4000 ? v : NaN);

function tools(venue, cache) {
  const C = Math.cos(venue.lat * Math.PI / 180);
  return {
    toLatLng: (x, y) => [venue.lat + y / M, venue.lng + x / (M * C)],
    box: (x0, y0, x1, y1) => [venue.lat + y0 / M, venue.lng + x0 / (M * C), venue.lat + y1 / M, venue.lng + x1 / (M * C)].join(','),
    async get(name, url, body) {
      const file = join(cache, name);
      if (existsSync(file)) return readFileSync(file);
      for (let i = 1; ; i++) {
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(90000), headers: { 'User-Agent': 'venue-bake/1.0' }, ...(body ? { method: 'POST', body } : {}) });
          const got = Buffer.from(await res.arrayBuffer());
          if (!res.ok || /xml/.test(res.headers.get('content-type') || '')) throw new Error(`${res.status} ${got.toString('utf8', 0, 200)}`);
          writeFileSync(file, got);
          return got;
        } catch (err) {
          if (i >= 5) throw err;
          await new Promise(r => setTimeout(r, 1500 * i));
        }
      }
    }
  };
}

// --- France: IGN's Géoplateforme. No key, about 100 MB. ---

const IGN_WMS = 'https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:4326';
const IGN_WFS = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&TYPENAMES=BDTOPO_V3:batiment';

async function ign(venue, cache) {
  const { box, get } = tools(venue, cache);
  /** A height model as four quarters. */
  const heights = async (name, layer, step) => {
    const n = R / step + 1;
    const quarters = await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(async ([qx, qy]) => {
      const x0 = -R + qx * R;
      const y0 = -R + qy * R;
      const h = step / 2;
      const b = await get(`${name}_${qx}${qy}.bil`, `${IGN_WMS}&LAYERS=IGNF_LIDAR-HD_${layer}_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`
        + `&BBOX=${box(x0 - h, y0 - h, x0 + R + h, y0 + R + h)}&WIDTH=${n}&HEIGHT=${n}&FORMAT=${encodeURIComponent('image/x-bil;bits=32')}`);
      return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    }));
    return (x, y) => {
      const qx = x >= 0 ? 1 : 0;
      const qy = y >= 0 ? 1 : 0;
      const i = Math.round((x + R - qx * R) / step);
      const j = Math.round((R - (y + R - qy * R)) / step);
      return i < 0 || j < 0 || i >= n || j >= n ? NaN : usable(quarters[qy * 2 + qx][j * n + i]);
    };
  };
  const outlines = async () => {
    const all = [];
    for (let at = 0; ; at += 5000) {
      const d = JSON.parse(await get(`bat_${at}.json`, `${IGN_WFS}&COUNT=5000&STARTINDEX=${at}&SORTBY=cleabs&BBOX=${box(-R, -R, R, R)},urn:ogc:def:crs:EPSG::4326`));
      for (const f of d.features) {
        if (f.properties.etat_de_l_objet !== 'En service') continue;
        const polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
        all.push({ rings: polys.map(([outer]) => outer.slice(0, -1)), church: /Eglise|Chapelle|Tour/.test(f.properties.nature) });
      }
      if (d.features.length < 5000) return all;
    }
  };
  const [ground, surface, houses] = await Promise.all([heights('mnt', 'MNT', 2), heights('mns', 'MNS', 1), outlines()]);
  return {
    ground, surface, outlines: houses, sea: 0.35,
    photo: (name, g) => get(name, `${IGN_WMS}&LAYERS=HR.ORTHOIMAGERY.ORTHOPHOTOS&BBOX=${box(g.x, g.y, g.x + spanOf(g), g.y + spanOf(g))}&WIDTH=2048&HEIGHT=2048&FORMAT=image/jpeg`)
  };
}

// --- Portugal: DGT's laser scan, OpenStreetMap's outlines, DGT's photo. ---
// The heights need a free account, so a person fetches them: at
// https://cdd.dgterritorio.gov.pt/ take the 2 m GeoTIFFs "MDT-2m" (ground) and
// "MDS-2m" (surface) that cover 2 km round the venue into the cache folder.

/** An uncompressed one-band float GeoTIFF: { x0, y1, step, w, h, z }. */
export function readGeoTiff(b) {
  const le = b[0] === 0x49;
  const u16 = p => (le ? b.readUInt16LE(p) : b.readUInt16BE(p));
  const u32 = p => (le ? b.readUInt32LE(p) : b.readUInt32BE(p));
  const f64 = p => (le ? b.readDoubleLE(p) : b.readDoubleBE(p));
  const at = u32(4);
  const tag = {};
  for (let i = 0; i < u16(at); i++) {
    const p = at + 2 + i * 12;
    const type = u16(p + 2);
    const count = u32(p + 4);
    const size = { 3: 2, 4: 4, 12: 8 }[type];
    if (!size) continue;
    const from = size * count <= 4 ? p + 8 : u32(p + 8);
    tag[u16(p)] = Array.from({ length: count }, (_, k) => (type === 3 ? u16 : type === 4 ? u32 : f64)(from + k * size));
  }
  if ((tag[259] || [1])[0] !== 1 || tag[258][0] !== 32) throw new Error('only uncompressed 32-bit GeoTIFFs');
  const raw = Buffer.concat(tag[273].map((from, k) => b.subarray(from, from + tag[279][k])));
  const [w, h] = [tag[256][0], tag[257][0]];
  const z = Float32Array.from({ length: w * h }, (_, k) => (le ? raw.readFloatLE(k * 4) : raw.readFloatBE(k * 4)));
  return { x0: tag[33922][3], y1: tag[33922][4], step: tag[33550][0], w, h, z };
}

/** ETRS89 / Portugal TM06 (EPSG:3763), metres. */
export function ptTm06(lat, lng) {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const e2 = f * (2 - f);
  const D = Math.PI / 180;
  const arc = p => a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - 35 * e2 ** 3 / 3072 * Math.sin(6 * p));
  const p = lat * D;
  const n = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  const t = Math.tan(p) ** 2;
  const c = e2 / (1 - e2) * Math.cos(p) ** 2;
  const A = (lng + 8.133108333333334) * D * Math.cos(p);
  return [
    n * (A + (1 - t + c) * A ** 3 / 6),
    arc(p) - arc(39.66825833333333 * D) + n * Math.tan(p) * (A ** 2 / 2 + (5 - t + 9 * c + 4 * c * c) * A ** 4 / 24)
  ];
}

const DGT_WMS = 'https://cartografia.dgterritorio.gov.pt/wms/ortos2018?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:4326&LAYERS=Ortos2018-RGB';

async function dgt(venue, cache) {
  const { box, get, toLatLng } = tools(venue, cache);
  const heights = kind => {
    const files = readdirSync(cache).filter(f => f.startsWith(`${kind}-2m`) && f.endsWith('.tif'));
    if (!files.length) throw new Error(`no ${kind}-2m files in ${cache}: see tools/townSources.mjs`);
    const sheets = files.map(f => readGeoTiff(readFileSync(join(cache, f))));
    return (x, y) => {
      const [e, n] = ptTm06(...toLatLng(x, y));
      for (const s of sheets) {
        const i = Math.floor((e - s.x0) / s.step);
        const j = Math.floor((s.y1 - n) / s.step);
        if (i >= 0 && j >= 0 && i < s.w && j < s.h) return usable(s.z[j * s.w + i]);
      }
      return NaN;
    };
  };
  const area = box(-R, -R, R, R);
  const osm = JSON.parse(await get('osm_buildings.json', 'https://overpass-api.de/api/interpreter',
    new URLSearchParams({ data: `[out:json][timeout:60];(way["building"](${area});relation["building"](${area});way["historic"="fort"](${area}););out geom;` })));
  const outlines = osm.elements.map(e => {
    const lines = e.type === 'way' ? [e.geometry] : (e.members || []).filter(m => m.role === 'outer' && m.geometry).map(m => m.geometry);
    return {
      rings: lines.map(g => g.slice(0, -1).map(p => [p.lon, p.lat])).filter(r => r.length > 2),
      church: /church|chapel/.test(e.tags.building), name: e.tags.name || ''
    };
  });
  return {
    ground: heights('MDT'), surface: heights('MDS'), outlines, sea: 0.35,
    photo: (name, g) => get(name, `${DGT_WMS}&BBOX=${box(g.x, g.y, g.x + spanOf(g), g.y + spanOf(g))}&WIDTH=2048&HEIGHT=2048&FORMAT=image/jpeg`)
  };
}

export const sourceFor = venue => (venue.lng < -6 && venue.lat > 36.5 && venue.lat < 42.2 ? dgt : ign);
