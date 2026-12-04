import { metersToLatLng } from './trackSchema.js';
import { triangulate, simplifyPolyline, buildShoreModel, osmMapToElements } from './shoreGeom.js';
import { terrariumMeters } from './elevation.js';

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
const islet = way({ natural: 'coastline' }, [
  { x: -90, y: -90 }, { x: -50, y: -90 }, { x: -50, y: -50 }, { x: -90, y: -50 }
], true);

const model = buildShoreModel(
  [coast, house, church, wood, inland, pond, islet],
  geo,
  { x: 40, y: 20 },
  1500
);

assert(model.blocks.pos.length > 0, 'buildings extrude');
assert(model.woods.pos.length > 0, 'forest canopy exists');
assert(model.trees.length > 0, 'trees sit on the shore-facing wood');
const inlandTrees = model.trees.filter(t => t.x > 380);
assert(inlandTrees.length === 0, 'inland wood has a canopy and no tree row');

assert(model.shore.pos.length === 0, 'the beige shore wall is gone');
const h = (x, y) => model.field.sample(x, y);
const water = h(40, -20);
const deepWater = h(40, -120);
const bank = h(40, 22);
const inlandH = h(40, 80);
const pastWater = h(180, -40);
const pastLand = h(180, 50);
const pondIn = h(230, 225);
const pondBank = h(230, 168);
const isletTop = h(-70, -70);
const isletSea = h(-70, -20);
assert(water < 0.05, 'water side of the coast stays at sea level, got ' + water);
assert(deepWater < 0.05, 'open water stays flat, got ' + deepWater);
assert(model.field.isLand(40, 22) === true, 'the bank is land for the reality mesh');
assert(model.field.isLand(40, 80) === true, 'inland stays land past the bank');
assert(model.field.isLand(40, -120) === false, 'open water is not land');
assert(model.field.isLand(230, 225) === false, 'a lake is not land');
assert(bank > 0.6 && bank < 4, 'the bank is part way up inland of the waterline, got ' + bank);
assert(inlandH > 4 && inlandH <= 4.6, 'inland holds the rise, got ' + inlandH);
assert(pastWater < 0.05, 'sea past the end of the coast stays flat, got ' + pastWater);
assert(pastLand < 0.3, 'a coast is not extended into a false shore, got ' + pastLand);
assert(pondIn < 0.2, 'a lake stays at sea level, got ' + pondIn);
assert(pondBank > 0.4 && pondBank < 4.2, 'land beside a lake rises off the water, got ' + pondBank);
assert(isletTop > 0.6 && isletTop < 4.5, 'an islet rises out of the sea, got ' + isletTop);
assert(isletSea < 0.3, 'sea outside an islet stays flat, got ' + isletSea);

// Both shores claim the 30 m gap as their land side, the way dock edges do.
const slipNorth = way({ natural: 'coastline' }, [{ x: 450, y: 30 }, { x: 300, y: 30 }]);
const slipSouth = way({ natural: 'coastline' }, [{ x: 300, y: 0 }, { x: 450, y: 0 }]);
const slip = buildShoreModel([slipNorth, slipSouth], geo, { x: 370, y: 15 }, 400);
const slipWater = slip.field.sample(370, 15);
assert(slipWater < 0.25, 'water between facing shores stays flat, got ' + slipWater);

// Eastbound north shore (land to the north) and westbound south shore.
const bayNorth = way({ natural: 'coastline' }, [{ x: 500, y: 90 }, { x: 760, y: 90 }]);
const baySouth = way({ natural: 'coastline' }, [{ x: 760, y: 0 }, { x: 500, y: 0 }]);
const bayWiggle = way({ natural: 'coastline' }, [
  { x: 560, y: 20 }, { x: 700, y: 20 }, { x: 700, y: 70 }, { x: 560, y: 70 }
]);
const bay = buildShoreModel([bayNorth, baySouth, bayWiggle], geo, { x: 630, y: 45 }, 500);
assert(bay.field.sample(630, 45) < 0.2, 'a bay stays flat beside a harbor wiggle, got ' + bay.field.sample(630, 45));
assert(bay.field.sample(630, 140) > 3, 'land behind the bay shore still rises, got ' + bay.field.sample(630, 140));

const churchTop = maxZ(model.blocks, 70, 86, 36, 50);
const houseTop = maxZ(model.blocks, 30, 42, 40, 52);
const houseBase = minZ(model.blocks, 30, 42, 40, 52);
assert(churchTop >= 19, 'a church stands on the land and reads taller, got ' + churchTop);
assert(houseTop > 11 && houseTop < 14, 'a plain building keeps its height on the bank, got ' + houseTop);
assert(houseBase > 3.5, 'a house stands on the bank instead of the water, got ' + houseBase);
assert(model.trees.every(t => t.z >= 0), 'trees carry a land height');

function maxZ(mesh, x0, x1, y0, y1) {
  let z = 0;
  for (let i = 0; i < mesh.pos.length; i += 3) {
    const x = mesh.pos[i];
    const y = mesh.pos[i + 1];
    if (x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1) z = Math.max(z, mesh.pos[i + 2]);
  }
  return z;
}

function minZ(mesh, x0, x1, y0, y1) {
  let z = Infinity;
  for (let i = 0; i < mesh.pos.length; i += 3) {
    const x = mesh.pos[i];
    const y = mesh.pos[i + 1];
    if (x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1) z = Math.min(z, mesh.pos[i + 2]);
  }
  return z;
}

const xml = `<?xml version="1.0"?>
<osm>
  <node id="1" lat="${metersToLatLng(geo, -80, 0).lat}" lon="${metersToLatLng(geo, -80, 0).lng}"/>
  <node id="2" lat="${metersToLatLng(geo, 120, 0).lat}" lon="${metersToLatLng(geo, 120, 0).lng}"/>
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
assert(fromXml.blocks.pos.length > 0, 'map extract builds a building');
assert(fromXml.field.sample(20, 40) > 3, 'map extract lifts the land side');
assert(fromXml.field.sample(20, -20) < 0.25, 'map extract leaves the sea flat');

assert(Math.abs(terrariumMeters(128, 200, 0) - 200) < 0.01, 'terrarium bytes decode to metres');
const cliff = () => 140;
const cliffModel = buildShoreModel([coast, house], geo, { x: 40, y: 20 }, 400, cliff);
assert(cliffModel.counts.elevation, 'a real elevation sample is recorded');
assert(cliffModel.field.sample(40, -40) < 0.05, 'sea stays flat even when the elevation tile has a height there');
assert(cliffModel.field.sample(40, 60) > 120, 'a cliff keeps its real height, got ' + cliffModel.field.sample(40, 60));
const cliffBase = minZ(cliffModel.blocks, 30, 42, 40, 52);
assert(cliffBase > 120, 'a house sits on the cliff, not the flat bank, got ' + cliffBase);
const beach = buildShoreModel([coast], geo, { x: 40, y: 20 }, 400, () => 0.2);
assert(beach.field.sample(40, 80) > 4, 'a shore with no real rise keeps the short bank');
const graded = buildShoreModel([coast], geo, { x: 40, y: 20 }, 400, (x, y) => (y > 2 ? y * 0.4 : 0));
const at60 = graded.field.sample(40, 60);
assert(at60 > 18 && at60 < 30, 'a hillside follows the elevation instead of a spiked step, got ' + at60);

console.log('shoreGeom tests ok', model.counts, 'trees', model.trees.length);
