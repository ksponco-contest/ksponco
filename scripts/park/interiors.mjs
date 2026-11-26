// 한국체육산업개발 실감형 콘텐츠(GLB)를 웹용 실내 모델로 압축한다.
// 원본은 용량이 커서(79~310 MB) 저장소에 넣지 않고 assets/kspo/에 둔다.
// 정점 병합·양자화·간략화(삼각형 약 25%)·meshopt 압축으로 5~11 MB가 된다.
//
// KSPO DOME은 SketchUp에서 내보낸 DAE(475 MB, 인치·Z-up)만 제공되어 assimp로
// 먼저 GLB로 바꾼다. 텍스처는 GLB 옆 temp_export/ 폴더를 참조한다.
//   cd <DAE 폴더> && assimp export temp_export.dae KSPODome.glb -fglb2
//   cp KSPODome.glb assets/kspo/ && cp -R temp_export/temp_export assets/kspo/temp_export
import { existsSync, mkdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";

const models = {
  "art.glb": "assets/kspo/WooriArtHall.glb",
  "handball.glb": "assets/kspo/SKHandBall.glb",
  "kspodome.glb": "assets/kspo/KSPODome.glb",
};
mkdirSync("public/models/interior", { recursive: true });
for (const [name, source] of Object.entries(models)) {
  if (!existsSync(source)) {
    console.warn(`건너뜀: ${source} 없음`);
    continue;
  }
  const target = `public/models/interior/${name}`;
  const run = spawnSync(
    "npx",
    [
      "--yes",
      "@gltf-transform/cli@4.2.1",
      "optimize",
      source,
      target,
      "--compress",
      "meshopt",
      "--simplify-ratio",
      "0.25",
      "--simplify-error",
      "0.001",
      "--texture-compress",
      "webp",
    ],
    { stdio: "inherit" },
  );
  if (run.status !== 0) process.exit(run.status ?? 1);
  console.log(`${target} ${(statSync(target).size / 1e6).toFixed(1)} MB`);
}
