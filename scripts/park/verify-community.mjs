import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const base = process.env.PARK_URL || "http://localhost:3000";
const screenshotDir = process.env.PARK_SCREENSHOT_DIR || "docs/verification";
mkdirSync(screenshotDir, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-proxy-server"],
});

try {
  for (const mobile of [false, true]) {
    const viewport = mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 900 };
    const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base);
    await page.locator("canvas").waitFor();
    await page.getByRole("button", { name: "커뮤니티", exact: true }).click();

    const dialog = page.getByRole("dialog", { name: "올림픽공원 커뮤니티" });
    await dialog.waitFor();
    const rect = await dialog.boundingBox();
    assert.ok(rect, "커뮤니티 중앙 패널이 없음");
    assert.ok(
      Math.abs(rect.x + rect.width / 2 - viewport.width / 2) <= 2,
      `가운데 정렬이 아님: ${JSON.stringify(rect)}`,
    );

    const tabs = await dialog
      .getByRole("navigation", { name: "게시판 고르기" })
      .getByRole("button")
      .allTextContents();
    assert.deepEqual(tabs, ["찾아요", "같이 가요", "대기 꿀팁"]);
    assert.deepEqual(
      await dialog
        .getByRole("navigation", { name: "찾는 종류" })
        .getByRole("button")
        .allTextContents(),
      ["전체", "일행 놓침", "분실물", "인연 찾기"],
    );

    const cards = dialog.locator(".communityCard");
    if ((await cards.count()) > 1) {
      const heights = await cards.evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().height),
      );
      assert.ok(Math.max(...heights) - Math.min(...heights) <= 1, heights);
    }
    await cards.first().click();
    await page.waitForURL(/\/community\/[^/]+$/);
    const back = page.getByRole("link", { name: "커뮤니티로 돌아가기" });
    await back.waitFor();
    const backBox = await back.boundingBox();
    assert.ok(backBox && backBox.height >= 38, `뒤로가기 UI가 깨짐: ${JSON.stringify(backBox)}`);
    assert.equal(await page.getByRole("button", { name: "신고", exact: true }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "댓글 신고" }).count(), 0);
    await back.click();
    await page.waitForURL(base + "/?mode=community");
    await page.getByRole("dialog", { name: "올림픽공원 커뮤니티" }).waitFor();

    if (!mobile) {
      const title = `브라우저 검증용 꿀팁 ${Date.now()}`;
      await dialog.getByRole("button", { name: "글 남기기" }).click();
      const form = page.getByRole("form", { name: "글 남기기" });
      await form.getByLabel("게시판").selectOption("꿀팁");
      const facility = form.getByLabel("공연장");
      const placeNames = await facility.locator("option").allTextContents();
      assert.ok(placeNames.slice(1).every((name) => name.trim()), placeNames);
      await facility.selectOption("venue_kspodome");
      const event = form.getByLabel("공연 태그 (선택)");
      const eventValue = await event.locator("option").nth(1).getAttribute("value");
      assert.ok(eventValue, "태그할 공연이 없음");
      await event.selectOption(eventValue);
      await form.getByLabel("제목").fill(title);
      await form.getByLabel("내용").fill("공연과 장소가 함께 붙는지 확인합니다.");
      await form.getByLabel("닉네임").fill("검증봇");

      const discard = page.waitForEvent("dialog", { timeout: 1500 });
      const backdropClick = page.mouse.click(2, 2);
      const discardDialog = await discard;
      assert.match(discardDialog.message(), /작성 중/);
      await discardDialog.dismiss();
      await backdropClick;
      await form.waitFor();

      await form.getByRole("button", { name: "올리기" }).click();
      await form.getByRole("alert").filter({ hasText: "비밀번호" }).waitFor();
      const postPassword = form.getByLabel("게시글 비밀번호", { exact: true });
      const postPasswordConfirm = form.getByLabel("비밀번호 확인");
      assert.equal(await postPassword.getAttribute("aria-invalid"), "true");
      assert.match(
        await postPassword.evaluate((input) => getComputedStyle(input).borderColor),
        /rgb\((?:1\d\d|2[0-5]\d),\s*(?:[0-8]?\d),\s*(?:[0-8]?\d)\)/,
      );
      await postPassword.fill("1234");
      await form.getByRole("button", { name: "올리기" }).click();
      await form.getByRole("alert").filter({ hasText: "일치" }).waitFor();
      assert.equal(await postPasswordConfirm.getAttribute("aria-invalid"), "true");
      await postPasswordConfirm.fill("1234");
      await form.getByRole("button", { name: "올리기" }).click();

      await dialog.locator(".communityCard", { hasText: title }).click();
      await page.waitForURL(/\/community\/[^/]+$/);
      const detail = page.getByRole("main", { name: "게시글 상세" });
      await detail.locator("dt", { hasText: "공연" }).waitFor();
      await detail.locator("dt", { hasText: "장소" }).waitFor();
      const comments = page.locator(".communityComments");
      await comments.getByRole("heading", { name: "댓글" }).waitFor();
      await comments.getByLabel("닉네임").fill("브라우저검증");
      await comments.getByLabel("댓글 남기기").fill("비밀번호 댓글 검증");
      await comments.getByLabel("댓글 비밀번호", { exact: true }).fill("comment1");
      await comments.getByLabel("비밀번호 확인").fill("comment1");
      const commentResponse = page.waitForResponse((response) =>
        response.url().includes("/comments") && response.request().method() === "POST",
      );
      await comments.getByRole("button", { name: "댓글 등록" }).click();
      assert.equal((await commentResponse).status(), 201);
      const comment = comments.locator("li", { hasText: "비밀번호 댓글 검증" });
      await comment.waitFor();
      await comment.getByRole("button", { name: "댓글 삭제" }).click();
      await comment.getByLabel("댓글 비밀번호").fill("comment1");
      const commentDelete = page.waitForResponse((response) =>
        response.url().includes("/comments/") && response.request().method() === "DELETE",
      );
      await comment.getByRole("button", { name: "확인" }).click();
      assert.equal((await commentDelete).status(), 204);
      await comment.waitFor({ state: "detached" });
      await page.getByLabel("수정·삭제 비밀번호").fill("1234");
      await page.getByRole("button", { name: "수정" }).click();
      const edit = page.getByRole("form", { name: "글 수정" });
      await edit.getByLabel("제목").fill(`수정된 ${title}`);
      await edit.getByRole("button", { name: "수정 완료" }).click();
      await detail.getByText(`수정된 ${title}`).waitFor();
      await page.getByRole("button", { name: "삭제", exact: true }).click();
      await page.waitForURL(base + "/");
    }

    await page.screenshot({
      path: `${screenshotDir}/community${mobile ? "-mobile" : ""}.png`,
    });
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("community browser verification: pass");
} finally {
  await browser.close();
}
