import { chromium } from "playwright-core";
import { PerspectiveCamera, Vector3 } from "three";
import { mkdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
const base = process.env.PARK_URL || "http://127.0.0.1:3000";
mkdirSync("docs/verification", { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-proxy-server"],
});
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
      style: ".debug {display:none}",
      path: "docs/verification/" + (mobile ? "mobile" : "desktop") + ".png",
    });
    await page.evaluate(() => {
      window.parkTestCanvas = document.querySelector("canvas");
    });
    const menu = (name) => page
      .getByRole("navigation", { name: "공원 메뉴" })
      .getByRole("button", { name, exact: true });
    const layerSwitch = (name) => page.getByRole("switch", { name, exact: true });
    const changeLayer = (label) => page.getByText(label, { exact: true }).click();
    await menu("공연").click();
    await page.locator(".eventTrack").getByRole("button").first().click();
    await page.getByRole("link", { name: "공식 공연 안내" }).waitFor();
    await page.getByRole("button", { name: "도보 경로", exact: true }).click();
    await page.locator(".routeInput select").waitFor();
    await page
      .locator(".routeInput")
      .getByText(/도보 .+분 예상/)
      .waitFor();
    await page.getByRole("button", { name: "공연 상세 닫기" }).click();
    await menu("주차").click();
    await page.locator(".modeSummary").waitFor();
    await menu("혼잡도").click();
    await page.locator(".legend").waitFor();
    await page.getByRole("button", {name:"레이어",exact:true}).click();
    assert.equal(await layerSwitch("혼잡도").isChecked(), true);
    const rect = await page.locator("canvas").boundingBox();
    assert.deepEqual(rect,{x:0,y:0,...page.viewportSize()});
    await menu("탐색").click();
    assert.equal(
      await page.evaluate(
        () => window.parkTestCanvas === document.querySelector("canvas"),
      ),
      true,
    );
    await page.getByRole("button", { name: "보행 시점" }).click();
    const picker = page.getByRole("region", { name: "보행 출발 위치 선택 지도" });
    await picker.waitFor();
    await page.waitForTimeout(800);
    await page.mouse.click(10, page.viewportSize().height * 0.25);
    await page.getByText("공원 경계 안의 걸을 수 있는 곳에 핀을 놓아 주세요.").waitFor();
    assert.equal(await page.locator("#walk-position").count(), 0);
    const pickX = page.viewportSize().width * 0.55;
    const pickY = page.viewportSize().height * 0.57;
    await page.mouse.move(pickX - 24, pickY);
    await page.mouse.down();
    await page.mouse.move(pickX, pickY, { steps: 6 });
    await page.mouse.up();
    const marker = page.locator("#walk-position");
    await page.waitForFunction(() =>
      document.querySelector("#walk-position")?.hasAttribute("transform"),
    );
    await page.waitForTimeout(700);
    await page.screenshot({
      style: ".debug{display:none}",
      path: "docs/verification/" + (mobile ? "walk-mobile" : "walk") + ".png",
    });
    const before = await marker.getAttribute("transform");
    if (mobile) {
      const forward = await page
        .getByRole("button", { name: "앞으로", exact: true })
        .boundingBox();
      await page.mouse.move(forward.x + 20, forward.y + 18);
      await page.mouse.down();
      await page.waitForTimeout(600);
      await page.mouse.up();
    } else {
      await page.keyboard.down("w");
      await page.waitForTimeout(600);
      await page.keyboard.up("w");
    }
    assert.notEqual(await marker.getAttribute("transform"), before);
    const moved = await marker.getAttribute("transform");
    await page.mouse.move(270, 300);
    await page.mouse.down();
    await page.mouse.move(340, 280, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction(
      (prior) =>
        document.querySelector("#walk-position")?.getAttribute("transform") !==
        prior,
      moved,
    );
    await page.getByRole("button", { name: "위치 변경" }).click();
    await page.waitForTimeout(700);
    const bounds = await page.locator("canvas").boundingBox();
    const nextX = bounds.x + bounds.width * 0.55 + 8;
    const nextY = bounds.y + bounds.height * 0.57 + 8;
    if (mobile) await page.touchscreen.tap(nextX, nextY);
    else await page.mouse.click(nextX, nextY);
    await marker.waitFor();
    await page.waitForFunction(() =>
      document.querySelector("#walk-position")?.hasAttribute("transform"),
    );
    assert.notEqual(await marker.getAttribute("transform"), before);
    await page.getByRole("button", { name: "전체 지도", exact: true }).click();
    if (!mobile) {
      await page
        .locator("button.maplabel")
        .filter({ hasText: "KSPO DOME" })
        .click();
      await page.waitForTimeout(950);
      await page.locator(".contextScroll h2").waitFor();
      await page.screenshot({
        style: ".debug{display:none}",
        path: "docs/verification/venue.png",
      });
      await page.getByRole("button", { name: "카메라 초기화" }).click();
    }
    if (!mobile) {
      await page.getByRole("button",{name:"레이어",exact:true}).click();
      await changeLayer("시설 라벨");
      assert.equal(await layerSwitch("시설 라벨").isChecked(), false);
      await menu("탐색").click();
    }
    for (const name of [
      "KSPO DOME",
      "티켓링크 라이브 아레나",
      "올림픽홀",
      "우리금융아트홀",
      "88호수 수변무대",
    ]) {
      await page.getByPlaceholder("공연, 시설, 주차장 검색").fill(name);
      await page.locator(".searchResults .result").first().click();
      assert.equal(await page.locator(".contextScroll h2").textContent(), name);
      if (!mobile) {
        // After focusing, project the roof centre into the canvas. Click the
        // actual mesh with DOM labels hidden and check that picking reopens it.
        await page.waitForTimeout(1300);
        await page.getByRole("button", { name: "선택 해제" }).click();
        const building = JSON.parse(
          readFileSync("public/data/park.json"),
        ).buildings.find((b) => b.name?.ko === name);
        const rect = await page.locator("canvas").boundingBox();
        const cam = new PerspectiveCamera(
          48,
          rect.width / rect.height,
          5,
          16000,
        );
        cam.position.set(130, 235, 240);
        cam.lookAt(0, 0, 0);
        cam.updateMatrixWorld();
        const roof = new Vector3(0, building.height, 0).project(cam);
        await page.mouse.click(
          rect.x + ((roof.x + 1) * rect.width) / 2,
          rect.y + ((1 - roof.y) * rect.height) / 2,
        );
        assert.equal(
          await page
            .locator(".contextScroll h2")
            .textContent({ timeout: 2500 }),
          name,
        );
      }
    }
    await page.getByPlaceholder("공연, 시설, 주차장 검색").fill("P1A");
    await page.locator(".searchResults .result").first().click();
    assert.doesNotMatch(await page.locator(".contextScroll").innerText(), /최근 기록/);
    await page.getByRole("button",{name:"레이어",exact:true}).click();
    await changeLayer("수계");
    assert.equal(await layerSwitch("수계").isChecked(), false);
    if (!mobile) {
      // Isolate the OSM layer stack in the same renderer to check the base scene.
      await page.route("**/data/park.json", async (route) => {
        const response = await route.fetch();
        const p = await response.json();
        p.layers = p.layers.filter((l) => l.source === "osm");
        for (const kind of ["grass", "plaza", "path"])
          p.terrainMeshes[kind] = { xz: [], index: [] };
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
