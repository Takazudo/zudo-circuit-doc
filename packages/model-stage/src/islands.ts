// @takazudo/zudo-model-stage/islands — side-effect module that registers the
// package's island. zfb's scanner enters a package through a bare import and
// follows only relative ones inside it, so this edge must stay relative. Import
// it once from a file under `pages/`.
import "./islands/model-stage-island.tsx";
