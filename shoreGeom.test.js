import { metersToLatLng } from './trackSchema.js';
import { triangulate, simplifyPolyline, buildShoreModel, osmMapToElements } from './shoreGeom.js';

const geo = { origin: { lat: 60.185, lng: 25.04 }, rotationDeg: 0 };

function way(tags, meters, closed = false) {
  const ring = closed ? meters.concat([meters[0]]) : meters;
  return {
    type: 'way',
    tags,
    geometry: ring.map(p => {
      const ll = metersToLatLng(geo, p.x, p.y);
      return { lat: ll.lat, lon: ll.lng };
    })
  };
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
const tris = triangulate(square);
assert(tris.length === 6, 'square has two triangles, got ' + tris.length);

const line = [];
for (let i = 0; i <= 10; i++) line.push({ x: i * 10, y: i % 2 ? 0.2 : 0 });
const simple = simplifyPolyline(line, 1);
assert(simple.length < line.length, 'simplify drops the wobble');
assert(simple[0].x === 0 && simple[simple.length - 1].x === 100, 'simplify keeps the ends');

const coast = way({ natural: 'coastline' }, [{ x: -40, y: 0 }, { x: 120, y: 0 }]);
const house = way({ building: 'yes' }, [
  { x: 30, y: 40 }, { x: 42, y: 40 }, { x: 42, y: 52 }, { x: 30, y: 52 }
], true);
const church = way({ building: 'church', name: 'Chapel' }, [
  { x: 70, y: 36 }, { x: 86, y: 36 }, { x: 86, y: 50 }, { x: 70, y: 50 }
], true);
const wood = way({ landuse: 'forest' }, [
  { x: 0, y: 8 }, { x: 80, y: 8 }, { x: 80, y: 50 }, { x: 0, y: 50 }
], true);
const inland = way({ natural: 'wood' }, [
  { x: 400, y: 400 }, { x: 460, y: 400 }, { x: 460, y: 460 }, { x: 400, y: 460 }
], true);
const pond = way({ natural: 'water' }, [
  { x: 200, y: 200 }, { x: 260, y: 200 }, { x: 260, y: 250 }, { x: 200, y: 250 }
], true);

const model = buildShoreModel(
  [coast, house, church, wood, inland, pond],
  geo,
  { x: 40, y: 20 },
  1500
);

assert(model.blocks.pos.length > 0, 'buildings extrude');
assert(model.woods.pos.length > 0, 'forest canopy exists');
assert(model.trees.length > 0, 'trees sit on the shore-facing wood');
const inlandTrees = model.trees.filter(t => t.x > 380);
assert(inlandTrees.length === 0, 'inland wood has a canopy and no tree row');

let landSide = false;
for (let i = 0; i < model.shore.pos.length; i += 3) {
  const x = model.shore.pos[i];
  const y = model.shore.pos[i + 1];
  const z = model.shore.pos[i + 2];
  if (x > -40 && x < 120 && y > 6 && z > 1) landSide = true;
}
assert(landSide, 'coast wall stands on the land side of the line');

let pondLand = false;
for (let i = 0; i < model.shore.pos.length; i += 3) {
  const x = model.shore.pos[i];
  const y = model.shore.pos[i + 1];
  if (x > 190 && x < 270 && (y < 198 || y > 252 || x < 198 || x > 262)) pondLand = true;
}
assert(pondLand, 'lake wall sits outside the water');

const churchTop = maxZ(model.blocks, 70, 86, 36, 50);
const houseTop = maxZ(model.blocks, 30, 42, 40, 52);
assert(churchTop >= 16, 'a church reads taller than a default roof, got ' + churchTop);
assert(houseTop > 7 && houseTop < 10, 'a plain building stays a low box, got ' + houseTop);

function maxZ(mesh, x0, x1, y0, y1) {
  let z = 0;
  for (let i = 0; i < mesh.pos.length; i += 3) {
    const x = mesh.pos[i];
    const y = mesh.pos[i + 1];
    if (x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1) z = Math.max(z, mesh.pos[i + 2]);
  }
  return z;
}

const xml = `<?xml version="1.0"?>
<osm>
  <node id="1" lat="${metersToLatLng(geo, 0, 0).lat}" lon="${metersToLatLng(geo, 0, 0).lng}"/>
  <node id="2" lat="${metersToLatLng(geo, 40, 0).lat}" lon="${metersToLatLng(geo, 40, 0).lng}"/>
  <node id="3" lat="${metersToLatLng(geo, 10, 12).lat}" lon="${metersToLatLng(geo, 10, 12).lng}"/>
  <node id="4" lat="${metersToLatLng(geo, 18, 12).lat}" lon="${metersToLatLng(geo, 18, 12).lng}"/>
  <node id="5" lat="${metersToLatLng(geo, 18, 20).lat}" lon="${metersToLatLng(geo, 18, 20).lng}"/>
  <node id="6" lat="${metersToLatLng(geo, 10, 20).lat}" lon="${metersToLatLng(geo, 10, 20).lng}"/>
  <way id="9">
    <nd ref="1"/>
    <nd ref="2"/>
    <tag k="natural" v="coastline"/>
  </way>
  <way id="10">
    <nd ref="3"/><nd ref="4"/><nd ref="5"/><nd ref="6"/><nd ref="3"/>
    <tag k="building" v="yes"/>
    <tag k="name" v="Boat &amp; Co"/>
  </way>
  <way id="11">
    <nd ref="1"/>
    <tag k="highway" v="path"/>
  </way>
</osm>`;
const parsed = osmMapToElements(xml);
assert(parsed.length === 2, 'map extract keeps coast and building, got ' + parsed.length);
assert(parsed[0].geometry.length === 2, 'coastline keeps both nodes');
assert(parsed[1].tags.name === 'Boat & Co', 'tag entities decode, got ' + parsed[1].tags.name);
const fromXml = buildShoreModel(parsed, geo, { x: 20, y: 10 }, 500);
assert(fromXml.shore.pos.length > 0 && fromXml.blocks.pos.length > 0, 'map extract builds a shore and a building');

console.log('shoreGeom tests ok', model.counts, 'trees', model.trees.length);
