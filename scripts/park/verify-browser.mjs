import { chromium } from "playwright-core";
import { PerspectiveCamera, Vector3 } from "three";
import { gzipSync } from "node:zlib";
import { mkdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
const base = process.env.PARK_URL || "http://127.0.0.1:3000";
mkdirSync("docs/verification", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true, args:["--no-proxy-server"] });
try {
  console.log("Chrome", browser.version());
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/?debug");
    await page.locator("canvas").waitFor();
    await page.waitForFunction(() =>
      document.querySelector(".debug")?.textContent.includes("triangles"),
    );
    await page.waitForTimeout(1600);
    const samples = [];
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(1050);
      samples.push(await page.locator(".debug").textContent());
    }
    console.log("Steady scene samples", samples);
    if (!mobile && process.env.PARK_URL) {
      const paths = await page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .map((r) => new URL(r.name).pathname)
          .filter((p) => p.endsWith(".js") || p.startsWith("/data/")),
      );
      const sizes = [...new Set(paths)].map((p) => readFileSync("out" + p));
      console.log(
        "Initial JS + JSON bytes",
        sizes.reduce((n, b) => n + b.length, 0),
        "gzip",
        sizes.reduce((n, b) => n + gzipSync(b).length, 0),
      );
    }
    console.log(
      mobile ? "Mobile viewport" : "Desktop",
      await page.locator(".debug").textContent(),
    );
    console.log(
      await page.evaluate(() => {
        const gl = document.querySelector("canvas").getContext("webgl2");
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return ext
          ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER);
      }),
    );
    await page.screenshot({
      path: "docs/verification/" + (mobile ? "mobile" : "desktop") + ".png",
    });
    if (!mobile) {
      await page
        .locator("button.maplabel")
        .filter({ hasText: "KSPO DOME" })
        .click();
      await page.waitForTimeout(950);
      await page.screenshot({ path: "docs/verification/venue.png" });
      await page.getByRole("button", { name: "카메라 초기화" }).click();
    }
    if (mobile) await page.locator(".handle").click();
    const panel = page.locator(mobile ? ".sheet" : ".directory");
    if(!mobile){
      await page.locator(".layerButton").click();
      await page.getByRole("button",{name:"시설 라벨",exact:true}).click();
      await page.getByRole("button",{name:"레이어 닫기"}).click();
    }
    for (const name of [
      "KSPO DOME",
      "티켓링크 라이브 아레나",
      "올림픽홀",
      "우리금융아트홀",
      "88호수 수변무대",
    ]) {
      await page.getByPlaceholder("시설명 또는 주차구역 검색").fill(name);
      await panel.locator(".result").first().click();
      assert.equal(
        await page.locator(mobile ? ".sheetBody h2" : ".info h2").textContent(),
        name,
      );
      if(!mobile){
        // After focusing, project the roof centre into the canvas. Click the
        // actual mesh with DOM labels hidden and check that picking reopens it.
        await page.waitForTimeout(1300);
        await page.getByRole("button",{name:"선택 해제"}).click();
        const building=JSON.parse(readFileSync("public/data/park.json")).buildings.find(b=>b.name?.ko===name);
        const rect=await page.locator("canvas").boundingBox();
        const cam=new PerspectiveCamera(48,rect.width/rect.height,5,16000);
        cam.position.set(130,235,240);cam.lookAt(0,0,0);cam.updateMatrixWorld();
        const roof=new Vector3(0,building.height,0).project(cam);
        await page.mouse.click(rect.x+(roof.x+1)*rect.width/2,rect.y+(1-roof.y)*rect.height/2);
        assert.equal(await page.locator(".info h2").textContent({timeout:2500}),name);
      }
    }
    await page.getByPlaceholder("시설명 또는 주차구역 검색").fill("P1A");
    await panel.locator(".result").first().click();
    assert.match(
      await page.locator(mobile ? ".sheetBody" : ".info").innerText(),
      /최근 기록/,
    );
    await page.locator(".layerButton").click();
    const water = page.getByRole("button", { name: "수계", exact: true });
    await water.click();
    assert.equal(await water.getAttribute("aria-pressed"), "false");
    if (!mobile) {
      // Isolate the OSM layer stack in the same renderer to check the base scene.
      await page.route("**/data/park.json", async (route) => {
        const response = await route.fetch();
        const p = await response.json();
        p.layers = p.layers.filter((l) => l.source === "osm");
        p.pois = p.pois.filter((f) => f.source === "osm");
        p.decorativeTrees.points = [];
        await route.fulfill({ response, json: p });
      });
      await page.reload();
      await page.locator("button.maplabel").first().waitFor();
      await page.screenshot({ path: "docs/verification/osm.png" });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
