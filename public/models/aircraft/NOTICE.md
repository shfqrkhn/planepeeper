The aircraft models here are made by `tools/models/build-single.mjs`.

**b737, narrowbody, widebody-2eng, widebody-4eng**
From amvlab/aircraft-models (https://github.com/amvlab/aircraft-models, commit 91d835e8),
Copyright (c) 2026 amvlab, licensed CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/).
Changes: textures removed, one flat white material, meshes merged, simplified and turned.

**bizjet, drone, fighter, glider, helicopter, light-prop, regional-jet, turboprop**
From the top-view shapes in tar1090 (https://github.com/wiedehopf/tar1090, commit dee77cdc),
licensed GPL, version 2 or later (https://www.gnu.org/licenses/old-licenses/gpl-2.0.html).
Changes: each outline is given a little thickness. The outlines used are read from
`html/markers.js` there; that file and the build script above are their source.
