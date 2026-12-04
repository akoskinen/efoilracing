////////////////////////////////////////////////////////////
// elevation.js — worldwide ground height for the chase view.
//
// AWS Terrain Tiles (the Mapzen terrarium set) use the same Web Mercator
// tiles as the Esri satellite photo. Zoom 13 is about 10 m at Orkney and
// about 20 m at the equator, which is the detail of the ~30 m source.
// A pixel stores metres as (R * 256 + G + B / 256) - 32768, and the sea
// includes depth. The shore field ignores anything below the water and
// keeps the coastline mask, so the photo of the sea stays a flat plane.
////////////////////////////////////////////////////////////

import { latLngToWorldPx, metersToLatLng } from './trackSchema.js';

const TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
export const ELEVATION_ZOOM = 13;
const TILE_PX = 256;
const LOAD_MS = 8000;

export function terrariumMeters(r, g, b) {
  return r * 256 + g + b / 256 - 32768;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('elevation tile'));
    img.src = url;
  });
}

function bilinear(data, width, height, u, v) {
  if (u < 0 || v < 0 || u > width - 1 || v > height - 1) return null;
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = u - x0;
  const ty = v - y0;
  const at = (x, y) => {
    const i = (y * width + x) * 4;
    if (data[i + 3] < 128) return null;
    const h = terrariumMeters(data[i], data[i + 1], data[i + 2]);
    if (h < -500 || h > 9000) return null;
    return h;
  };
  const h00 = at(x0, y0);
  const h10 = at(x1, y0);
  const h01 = at(x0, y1);
  const h11 = at(x1, y1);
  if (h00 == null || h10 == null || h01 == null || h11 == null) {
    const ok = [h00, h10, h01, h11].filter(h => h != null);
    return ok.length ? ok[0] : null;
  }
  return (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty;
}

/**
 * Height in metres at a track-meter point, or null where no tile loaded.
 * Resolves null if the tiles do not arrive in time.
 */
export function loadElevationSampler(geo, center, radiusM) {
  if (typeof document === 'undefined' || !geo || !center) return Promise.resolve(null);
  const corners = [
    [center.x - radiusM, center.y - radiusM],
    [center.x + radiusM, center.y - radiusM],
    [center.x - radiusM, center.y + radiusM],
    [center.x + radiusM, center.y + radiusM]
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    const ll = metersToLatLng(geo, x, y);
    const p = latLngToWorldPx(ll.lat, ll.lng, ELEVATION_ZOOM);
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const tx0 = Math.floor(minX / TILE_PX);
  const tx1 = Math.floor(maxX / TILE_PX);
  const ty0 = Math.floor(minY / TILE_PX);
  const ty1 = Math.floor(maxY / TILE_PX);
  const nx = tx1 - tx0 + 1;
  const ny = ty1 - ty0 + 1;
  if (nx < 1 || ny < 1 || nx > 6 || ny > 6) return Promise.resolve(null);

  const width = nx * TILE_PX;
  const height = ny * TILE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return Promise.resolve(null);
  const originX = tx0 * TILE_PX;
  const originY = ty0 * TILE_PX;

  const tiles = [];
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const url = `${TILE_URL}/${ELEVATION_ZOOM}/${tx}/${ty}.png`;
      tiles.push(
        loadImage(url).then(img => {
          ctx.drawImage(img, (tx - tx0) * TILE_PX, (ty - ty0) * TILE_PX);
          return true;
        }).catch(() => false)
      );
    }
  }

  const done = Promise.all(tiles).then(flags => {
    if (!flags.some(Boolean)) return null;
    const data = ctx.getImageData(0, 0, width, height).data;
    return function elevationAt(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const ll = metersToLatLng(geo, x, y);
      const p = latLngToWorldPx(ll.lat, ll.lng, ELEVATION_ZOOM);
      return bilinear(data, width, height, p.x - originX, p.y - originY);
    };
  }).catch(() => null);

  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), LOAD_MS);
    done.then(sampler => {
      clearTimeout(timer);
      resolve(sampler);
    });
  });
}
