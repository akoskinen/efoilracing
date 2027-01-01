// boot.js — start the app so a browser never mixes old and new modules.
//
// GitHub Pages lets a browser keep every file for ten minutes, each on its
// own clock. Right after a push a visitor could get a new engine.js with an
// old chaseGround.js, and the game would not start (a missing import). Here
// every module is asked for its current fingerprint (ETag, or Last-Modified
// from a local server) with one HEAD request each, in parallel, and loaded
// through an import map as `name.js?v=<fingerprint>`. A changed file gets a
// new address, so a page only ever runs files that belong together.
//
// Usage, at the end of <body>:  <script src="boot.js"></script>
//                               <script>bootModules('engine.js')</script>
// Every local module must be in MODULES. boot.test.js checks that.
(function () {
  var MODULES = [
    'appClose.js', 'backdrop.js', 'boards.js', 'boardSetup.js', 'bubbles.js', 'cameraPanel.js', 'chaseAir.js', 'chaseBoard3d.js', 'chaseBuoys3d.js',
    'chaseCam.js', 'chaseDeep.js', 'chaseGround.js', 'chaseHills.js', 'chaseLand.js', 'chaseRings.js', 'chaseRock.js', 'chaseShore.js', 'chaseSpray.js',
    'chaseTown.js', 'chaseTrail.js', 'chaseWater.js', 'chaseWaves.js', 'clarity.js', 'cleanPlayer.js',
    'cloud.js', 'commentary.js', 'countries.js', 'designer.js', 'engine.js', 'firstRide.js', 'foilSetup.js', 'foilShapes.js', 'ghostPose.js', 'glLocations.js', 'globe.js', 'haptics.js',
    'helsinkiGpu.js', 'helsinkiMesh.js', 'helsinkiTiles.js', 'highscores.js', 'hillRing.js',
    'inflatedTetraBuoy.js', 'keyFocus.js', 'lapRules.js', 'lapCheck.js', 'lapMarks.js', 'lapPath.js', 'lumps.js', 'mapPad.js', 'motorSound.js', 'mouseView.js', 'openWater.js', 'padFocus.js', 'padIcons.js', 'padMenu.js', 'pathTour.js', 'propeller.js', 'qr.js', 'railTurn.js', 'realLaps.js', 'reef.js', 'replayCast.js', 'replayLink.js', 'replayShots.js', 'replayTalk.js', 'foam.js', 'rideHeight.js', 'riders.js', 'safeTop.js', 'shoreGeom.js',
    'shareReplay.js', 'shoreBreak.js', 'signIn.js', 'simBoard.js', 'soundCheck.js', 'surf.js', 'swell.js', 'swellPanel.js', 'touchDrive.js', 'touchView.js', 'townFile.js', 'townFront.js', 'townTrees.js', 'trackEdit.js', 'trackSchema.js', 'underwater.js', 'venueScape.js', 'viewPreset.js', 'waterClock.js', 'waterMask.js', 'waterSound.js',
    'waveRide.js', 'wetLens.js'
  ];
  // What the game imports from lib/, and what only the designer needs.
  var GAME_LIBS = ['lib/three/three.module.min.js', 'lib/three/three.core.min.js'];
  var DESIGNER_ONLY = ['designer.js', 'trackEdit.js'];
  // Past this, start without versions rather than keep the player waiting.
  var WAIT_MS = 2500;

  function start(entry, map) {
    if (map) {
      var im = document.createElement('script');
      im.type = 'importmap';
      im.textContent = JSON.stringify({ imports: map });
      document.head.appendChild(im);
    }
    // A browser finds out what a module imports only once it has it, so the
    // game came in steps: engine.js, then the rest, then three.js. This asks
    // for all of it at once. The map has to be in the page before the links.
    if (entry === 'engine.js') {
      MODULES.concat(GAME_LIBS).forEach(function (name) {
        if (DESIGNER_ONLY.indexOf(name) >= 0) return;
        var l = document.createElement('link');
        l.rel = 'modulepreload';
        l.href = (map && map['./' + name]) || name;
        document.head.appendChild(l);
      });
    }
    var s = document.createElement('script');
    s.type = 'module';
    s.src = (map && map['./' + entry]) || entry;
    document.body.appendChild(s);
  }

  function fingerprint(name) {
    return fetch(name, { method: 'HEAD', cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) return '';
        var v = r.headers.get('etag') || r.headers.get('last-modified') || '';
        return v.replace(/^W\//, '').replace(/"/g, '');
      })
      .catch(function () { return ''; });
  }

  window.bootModules = function (entry) {
    var maps = window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('importmap');
    if (!maps || !window.fetch || !window.Promise || location.protocol === 'file:') {
      start(entry, null);
      return;
    }
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      start(entry, null);
    }, WAIT_MS);
    Promise.all(MODULES.map(fingerprint)).then(function (prints) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      var map = {};
      var any = false;
      for (var i = 0; i < MODULES.length; i++) {
        if (!prints[i]) continue;
        map['./' + MODULES[i]] = './' + MODULES[i] + '?v=' + encodeURIComponent(prints[i]);
        any = true;
      }
      start(entry, any ? map : null);
    });
  };
})();
