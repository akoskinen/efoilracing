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
