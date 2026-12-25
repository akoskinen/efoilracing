////////////////////////////////////////////////////////////
// lairdShape.mjs — the shape of the Lift5 Laird 5'2, for tools/fixFoil.mjs and
// tools/lairdArt.mjs.
//
// Measured in Antti's straight-on product picture (deck, hull and side, nose up).
// Everything is in its pixels: `y` runs from the nose (210) to the tail (1850),
// and the board is 5'2, 1.575 m. That makes it 59 cm wide.
////////////////////////////////////////////////////////////

/** Model units (half a metre) per pixel. */
export const PX = 2 * 1.575 / 1640;
/** The middle of the mast plate, over the wing. */
export const MAST_Y = 1430;
/** Where the art has what: deck and hull side by side, then the carbon rail, all 1:1. */
export const ART = {
  w: 1400, h: 1700, top: 180, half: 320, deckX: 320, hullX: 960, deckMid: 457.5, hullMid: 1215,
  railX: 1296, railW: 32, blackX: 1370, blackY: 400
};
/** The hull's two edges, as shares of the half beam: outer, inner. */
export const CHINE = [0.92, 0.6];

const HALF = [[210, 37], [212, 52.5], [215, 63], [220, 76], [227, 89], [236, 103], [248, 118.5], [262, 132.5], [280, 149], [300, 164.5], [330, 184], [370, 206], [420, 228], [480, 249], [550, 268], [630, 284], [720, 296.5], [820, 305], [930, 308.5], [1040, 307.5], [1150, 302], [1260, 292.5], [1360, 279.5], [1450, 263.5], [1530, 245], [1600, 225.5], [1660, 203.5], [1710, 182], [1750, 160.5], [1780, 139.5], [1800, 123], [1815, 107.5], [1826, 92.5], [1834, 79], [1840, 65.5], [1844, 52], [1847, 27]];
// The side view, from the deck down (a bigger number is lower): deck, top and
// bottom of the carbon rail, the outer edge under it, keel.
const SIDE = [
  [210, 1692, 1698, 1698, 1699, 1702], [222, 1692.5, 1700, 1700, 1705, 1712], [240, 1693.5, 1703, 1704, 1715, 1722],
  [291, 1696, 1710, 1714, 1734, 1744], [358, 1700, 1715, 1726, 1748, 1762], [433, 1703, 1720, 1736, 1759, 1777],
  [508, 1707, 1724, 1744, 1768, 1790], [583, 1710, 1727, 1749, 1774, 1799.5], [658, 1713, 1730, 1754, 1779, 1807],
  [733, 1715, 1731.5, 1757, 1783, 1812], [808, 1717, 1732.5, 1760, 1786, 1816], [883, 1718, 1733.5, 1762, 1788, 1819],
  [1033, 1718, 1734, 1765, 1792, 1822.5], [1183, 1718, 1734, 1767, 1794, 1824], [1333, 1718, 1734, 1768.5, 1795, 1823.5],
  [1483, 1718, 1734, 1767, 1795, 1821.5], [1633, 1718, 1734, 1766, 1796, 1819.5], [1708, 1718.5, 1734.5, 1765, 1799, 1818.5],
  [1783, 1722, 1737, 1764.5, 1803, 1817], [1811, 1732, 1743, 1766, 1804, 1815.5], [1835, 1757, 1761, 1773, 1802, 1814],
  [1843, 1768, 1771, 1780, 1798, 1811], [1847, 1784, 1785, 1788, 1795, 1801]
];
// The pad on the deck, half its width: it steps in at the hand grips.
const PAD = [
  [388, 0], [391, 28], [398, 52], [420, 90], [460, 150], [500, 196], [520, 213], [540, 225], [580, 238], [620, 245], [660, 251], [740, 260.5],
  [820, 266.5], [900, 270], [926, 270], [932, 266], [962, 234], [972, 228], [1072, 227], [1080, 230], [1102, 257], [1110, 263], [1180, 262.5], [1260, 256.5],
  [1340, 248], [1420, 236.5], [1500, 222], [1580, 202.5], [1660, 177], [1700, 160.5], [1716, 152], [1728, 142], [1734, 128]
];
export const PAD_FROM = PAD[0][0];
export const PAD_TO = PAD[PAD.length - 1][0];

// A smooth line through the points that never overshoots them.
function curve(points, column) {
  const x = points.map(p => p[0]);
  const v = points.map(p => p[column]);
  const d = x.slice(1).map((b, i) => (v[i + 1] - v[i]) / (b - x[i]));
  const m = v.map((_, i) => i === 0 ? d[0] : i === v.length - 1 ? d[i - 1]
    : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return q => {
    if (q <= x[0]) return v[0];
    if (q >= x[x.length - 1]) return v[v.length - 1];
    let i = 0;
    while (q > x[i + 1]) i++;
    const h = x[i + 1] - x[i];
    const t = (q - x[i]) / h;
    return v[i] * (1 + 2 * t) * (1 - t) ** 2 + m[i] * h * t * (1 - t) ** 2
      + v[i + 1] * t * t * (3 - 2 * t) + m[i + 1] * h * t * t * (t - 1);
  };
}
export const halfBeam = curve(HALF, 1);
const pad = curve(PAD, 1);
export const padHalf = y => y < PAD_FROM || y > PAD_TO ? -99 : pad(y);
const side = [1, 2, 3, 4, 5].map(k => curve(SIDE, k));
export const deckAt = side[0];
/** The edge of one side of the board at `y`, from the middle of the deck round to the keel: strips of [x, height]. */
export function section(y) {
  const half = halfBeam(y);
  const [deck, top, low, edge, keel] = side.map(f => f(y));
  const round = Math.min(30, half * 0.5);      // how far in the deck starts to fall away
  const tuck = Math.min(5, (low - top) * 0.16 + 0.5);
  const strips = { deck: [], rail: [], outer: [], next: [], keel: [] };
  for (const f of [0, 0.5, 1]) strips.deck.push([(half - round) * f, deck]);
  for (const a of [0.3, 0.6, 0.85, 1]) {
    strips.deck.push([half - round + (round - tuck) * Math.sin(a * Math.PI / 2 * 0.8) / Math.sin(Math.PI / 2 * 0.8),
      deck + (top - deck) * (1 - Math.cos(a * Math.PI / 2 * 0.8)) / (1 - Math.cos(Math.PI / 2 * 0.8))]);
  }
  for (const a of [-1, -0.5, 0, 0.5, 1]) strips.rail.push([half - tuck * a * a, (top + low) / 2 + a * (low - top) / 2]);
  const inner = edge + (keel - edge) * 0.72;
  strips.outer.push([half - tuck, low], [half * CHINE[0], edge]);
  strips.next.push([half * CHINE[0], edge], [half * CHINE[1], inner]);
  strips.keel.push([half * CHINE[1], inner], [0, keel]);
  return strips;
}
