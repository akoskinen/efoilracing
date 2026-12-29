# From drone film to a cliff

How Nazaré's lighthouse rock and the wall south of it were made (27 December 2026). It runs on a Mac, with nothing sent anywhere. Work in a folder outside the project.

1. `swiftc -O grab.swift -o grab` (the same for `recon` and `toobj`).
2. **Stills.** `./grab film.mp4 kA 3840 131,131.6,…` takes 4K stills from one unbroken shot. Rock: 150 stills from 131 to 222 s. Wall: 130 from 223.4 to 275 s.
3. **Model.** `./recon kA oA2 medium` builds a textured model with Apple's photogrammetry, in about five minutes. Unpack `m.usdz` into `oA2/x`, run `./toobj oA2/m.usdz oA2`, and save its colour picture as `oA2/tex.bmp` with `sips -s format bmp`.
4. **Scan.** `node scan.mjs <folder with the DGT 50 cm files>`.
5. **Fit.** Find three or more places in both, put the similarity (`fit` in `lib.mjs`) in `oA2/T.json`, and run `node fit.mjs oA2 620`. Rock: 0.6 m off the scan in the middle case. Wall: 0.8 m (`fit.mjs oC 925 405`).
6. **Bake.** `node tools/rock/bake.mjs tools/rock/nazare.mjs <work folder>` writes `data/venues/<id>-rock.bin`. The pictures are `<id>-rock-1.jpg` and `-2.jpg` (2048 px, JPEG 78 to 80), in the order of `parts`.
7. **Plain rock.** `tile0.bmp` is a 940 px square cut from the still at 232.2 s. `tile.mjs` makes it seamless: `<id>-rock-tile.jpg`.

Set `filmed` in `index.json`: `parts`, and `sea`, the area where the sea comes up to the rock's own foot. Then run `bakeTown.mjs` and `bakeShore.mjs`.

# Menton's old town, from a film on Wikimedia Commons

Made on 29 December 2026 from "Aerial footage of Menton" by the Dronalist (CC BY 3.0), 3840 x 2160.

1. **Stills.** `node stills.mjs film.webm kA 663.5,677,0.13` plays the film in a Chrome started with `--headless=new --remote-debugging-port=9336` and saves frames named by film time. `kA` is 663.5 to 677 s (sideways along the arches), `kM` 641.6 to 663.2 s (backwards over the old town).
2. **Models.** `oA` from `kA` alone (`recon kA oA medium`). `oAM` from every second still of `kA` plus all of `kM` in one folder (`recon kAM oAM full unordered`, 9 minutes). Unpack as above.
3. **Scan.** `node scan-ign.mjs` fetches IGN's 0.5 m heights. Put `{"x0":-420,"y0":-260,"w":1000,"h":1400,"st":0.5}` in `window.json` in the work folder.
4. **Fit.** `node align.mjs oA '[0.194,0,0.41]' '[-120,-56,83]' '[195,210,225]' '[104,109,114]' 'y<0.12 && x>-0.45'` starts from the basilica's tower top and tries several sizes and directions: 0.7 m off the scan in the middle case. `oAM` starts from the cameras both models share (`poses.txt`): 0.95 m. `place.mjs <model>` then writes the corners in metres and prints how far off the scan each 25 m is.
5. **Bake.** `node front.mjs menton.mjs <work folder>` writes `<id>-front.bin`. Pictures, one per part: `-front-1.jpg` (4096 px) and `-front-1s.jpg` (2048 px, for touch screens). `front` in `index.json` is the number of parts.

The film's shot from the Garavan end (783 to 800 s) was tried and left out: it is in shade and sees the fronts from the side.
