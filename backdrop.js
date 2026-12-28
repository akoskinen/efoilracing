////////////////////////////////////////////////////////////
// backdrop.js — the ride, blurred, behind a full screen of its own.
//
// The board setup and the leaderboard stand in front of the last picture of the
// ride or the globe. It is taken once, small, as the screen opens, and the page's
// CSS blurs it, so nothing under it has to be drawn while the screen is up.
////////////////////////////////////////////////////////////

const PICTURE_PX = 200;    // the picture is this wide

/**
 * Copy the layers of the frame just drawn into `target`, the lowest first. Call it in
 * the same frame: a WebGL canvas forgets its picture after that. False if there is none.
 */
export function takePicture(target, layers) {
  const { width, height } = layers[layers.length - 1];
  if (!width || !height) return false;
  target.width = PICTURE_PX;
  target.height = Math.max(1, Math.round(PICTURE_PX * height / width));
  const c = target.getContext('2d');
  c.fillStyle = '#16242d';
  c.fillRect(0, 0, target.width, target.height);
  for (const layer of layers) {
    if (layer.width && layer.height) c.drawImage(layer, 0, 0, target.width, target.height);
  }
  return true;
}
