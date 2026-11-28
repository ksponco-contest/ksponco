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
    const communityTrigger = page.getByRole("button", { name: "커뮤니티", exact: true });
    await communityTrigger.click();

    const dialog = page.getByRole("dialog", { name: "올림픽공원 커뮤니티" });
    await dialog.waitFor();
    await page.waitForTimeout(400);
    const rect = await dialog.boundingBox();
    assert.ok(rect, "커뮤니티 중앙 패널이 없음");
    assert.ok(
      Math.abs(rect.x + rect.width / 2 - viewport.width / 2) <= 2,
      `가운데 정렬이 아님: ${JSON.stringify(rect)}`,
    );
    const headBox = await dialog.locator(".communityHead").boundingBox();
    const closeBox = await dialog.getByRole("button", { name: "커뮤니티 닫기" }).boundingBox();
    assert.ok(
      headBox && closeBox && closeBox.x + closeBox.width >= headBox.x + headBox.width - 26,
      `닫기 버튼이 오른쪽에 정렬되지 않음: ${JSON.stringify({ headBox, closeBox })}`,
    );
    assert.ok(closeBox.width >= 44 && closeBox.height >= 44, "닫기 터치 영역이 44px보다 작음");
    assert.equal(
      await dialog.evaluate((element) => element.contains(document.activeElement)),
      true,
      "커뮤니티를 열어도 포커스가 대화상자로 들어오지 않음",
    );

    const writeButton = dialog.getByRole("button", { name: "글 남기기" });
    await writeButton.click();
    const composeDialog = page.getByRole("dialog", { name: "글 남기기" });
    await composeDialog.waitFor();
    const composeClose = composeDialog.getByRole("button", { name: "닫기" });
    const composeSubmit = composeDialog.getByRole("button", { name: "올리기" });
    await composeSubmit.focus();
    await page.keyboard.press("Tab");
    assert.equal(
      await composeClose.evaluate((element) => document.activeElement === element),
      true,
      "작성 대화상자의 마지막에서 Tab을 눌러도 첫 항목으로 돌아오지 않음",
    );
    await page.keyboard.press("Escape");
    await composeDialog.waitFor({ state: "detached" });
    assert.equal(
      await writeButton.evaluate((element) => document.activeElement === element),
      true,
      "작성 대화상자를 닫은 뒤 열었던 버튼으로 포커스가 돌아오지 않음",
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(
      await communityTrigger.evaluate((element) => document.activeElement === element),
      true,
      "커뮤니티를 닫은 뒤 탭 버튼으로 포커스가 돌아오지 않음",
    );
    await communityTrigger.click();
    await dialog.waitFor();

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
    await page.waitForTimeout(300);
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
      // 여러 날 공연의 첫날이 지나도 새 동행 글이 즉시 만료되면 안 된다.
      const ongoing = await page.evaluate(async () => {
        const { items } = await fetch("/api/park/events").then((res) => res.json());
        const today = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Seoul",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date());
        return {
          today,
          event: items.find((item) => item.start < today && item.end >= today),
        };
      });
      assert.ok(ongoing.event, "검증할 진행 중인 여러 날 공연이 없음");
      const companionTitle = `브라우저 검증용 동행 ${Date.now()}`;
      await dialog.getByRole("button", { name: "글 남기기" }).click();
      const companion = page.getByRole("form", { name: "글 남기기" });
      await companion.getByLabel("게시판").selectOption("동행");
      await companion.getByLabel("공연").selectOption(ongoing.event.id);
      const visitDay = companion.getByLabel("같이 갈 날짜");
      assert.equal(await visitDay.inputValue(), ongoing.today);
      assert.equal(await visitDay.getAttribute("min"), ongoing.event.start);
      assert.equal(await visitDay.getAttribute("max"), ongoing.event.end);
      await companion.getByLabel("제목").fill(companionTitle);
      await companion.getByLabel("내용").fill("오늘 같이 갈 사람을 찾습니다.");
      await companion.getByLabel("닉네임").fill("검증봇");
      await companion.getByLabel("게시글 비밀번호", { exact: true }).fill("1234");
      await companion.getByLabel("비밀번호 확인").fill("1234");
      const companionResponse = page.waitForResponse((res) =>
        res.url().includes("/api/park/community") && res.request().method() === "POST",
      );
      await companion.getByRole("button", { name: "올리기" }).click();
      assert.equal((await companionResponse).status(), 201);
      const companionCard = dialog.locator(".communityCard", { hasText: companionTitle });
      await companionCard.waitFor();
      await companionCard.click();
      await page.getByLabel("수정·삭제 비밀번호").fill("1234");
      await page.getByRole("button", { name: "삭제", exact: true }).click();
      await page.waitForURL(base + "/");
      await page.evaluate(() => localStorage.removeItem("park-author"));
      await page.getByRole("button", { name: "커뮤니티", exact: true }).click();
      await dialog.waitFor();

      const title = `브라우저 검증용 꿀팁 ${Date.now()}`;
      await dialog.getByRole("button", { name: "글 남기기" }).click();
      const form = page.getByRole("form", { name: "글 남기기" });
      await form.getByLabel("게시판").selectOption("꿀팁");
      const facility = form.getByLabel("공연장");
      const placeNames = await facility.locator("option").allTextContents();
      assert.ok(placeNames.slice(1).every((name) => name.trim()), placeNames);
      // 이름이 같은 선택지가 늘어서 있으면 어느 것을 고를지 알 수 없다.
      const choosable = placeNames.slice(1, -1);
      assert.equal(
        new Set(choosable).size,
        choosable.length,
        "이름이 같은 장소 선택지가 남아 있음",
      );
      assert.ok(
        !choosable.some((name) => name.includes("이름 미확인")),
        "이름 없는 건물이 선택지에 들어감",
      );
      assert.equal(placeNames.at(-1)?.trim(), "직접 입력하기…");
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
      const comment = comments.locator("li", { hasText: "브라우저검증" });
      await comment.waitFor();
      await comment.getByRole("button", { name: "댓글 수정" }).click();
      await comment.getByLabel("댓글 내용").fill("수정된 댓글 검증");
      await comment.getByLabel("댓글 비밀번호").fill("comment1");
      const commentEdit = page.waitForResponse((response) =>
        response.url().includes("/comments/") && response.request().method() === "PATCH",
      );
      await comment.getByRole("button", { name: "저장" }).click();
      assert.equal((await commentEdit).status(), 200);
      await comment.getByText("수정된 댓글 검증").waitFor();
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
      // 고칠 수 없는 값은 폼에 나오지 않는다. 작성 폼을 그대로 띄우면 지저분해진다.
      for (const gone of ["게시판", "공연장", "닉네임", "게시글 비밀번호"])
        assert.equal(
          await edit.getByLabel(gone).count(),
          0,
          `수정 폼에 ${gone} 칸이 남아 있음`,
        );
      await edit.getByLabel("제목").fill(`수정된 ${title}`);
      await edit.getByLabel("오픈채팅 링크 (선택)").fill("https://open.kakao.com/o/verify");
      await edit.getByRole("button", { name: "수정 완료" }).click();
      await detail.getByText(`수정된 ${title}`).waitFor();
      await detail.locator("dt", { hasText: "연락" }).waitFor();
      await page.getByRole("button", { name: "삭제", exact: true }).click();
      await page.waitForURL(base + "/");

      // 시간을 몰라도, 고를 장소가 없어도 올라가야 한다.
      const lost = `브라우저 검증용 분실 ${Date.now()}`;
      // 30초 도배 제한은 제대로 걸린다. 다음 글은 다른 방문자로 올린다.
      await page.evaluate(() => localStorage.removeItem("park-author"));
      // 삭제하면 메인 지도로 돌아온다. 커뮤니티 탭을 다시 열어야 한다.
      await page.getByRole("button", { name: "커뮤니티", exact: true }).click();
      await dialog.waitFor();
      await dialog.getByRole("button", { name: "글 남기기" }).click();
      const find = page.getByRole("form", { name: "글 남기기" });
      await find.getByLabel("게시판").selectOption("찾아요");
      await find.getByLabel("무엇을 찾나요").selectOption("분실");
      await find.getByLabel("어디에서").selectOption("__직접입력");
      await find.getByLabel("장소 이름").fill("2번 게이트 앞 벤치");
      await find.getByLabel("언제 (선택)").fill("2026-11-27");
      await find.getByLabel("제목").fill(lost);
      await find.getByLabel("내용").fill("시각을 비워도 올라가는지 확인합니다.");
      await find.getByLabel("닉네임").fill("검증봇");
      await find.getByLabel("게시글 비밀번호", { exact: true }).fill("1234");
      await find.getByLabel("비밀번호 확인").fill("1234");
      const written = page.waitForResponse(
        (res) =>
          res.url().includes("/api/park/community") &&
          res.request().method() === "POST",
      );
      await find.getByRole("button", { name: "올리기" }).click();
      assert.equal((await written).status(), 201);

      // 인연 글의 긴 주의문은 걷어냈다.
      await dialog.getByRole("button", { name: "글 남기기" }).click();
      const relation = page.getByRole("form", { name: "글 남기기" });
      await relation.getByLabel("게시판").selectOption("찾아요");
      await relation.getByLabel("무엇을 찾나요").selectOption("인연");
      assert.equal(
        await relation.getByText("상대의 실명").count(),
        0,
        "인연 주의문이 남아 있음",
      );
      const leave = page.waitForEvent("dialog", { timeout: 1500 }).catch(() => null);
      const quit = relation.getByRole("button", { name: "그만두기" }).click();
      await (await leave)?.accept();
      await quit;

      // 일이 난 때가 카드에 드러나야 입력받는 이유가 있다.
      const lostCard = dialog.locator(".communityCard", { hasText: lost });
      await lostCard.waitFor();
      const foot = await lostCard.locator(".communityCardFoot").innerText();
      assert.match(foot, /11월 27일/, `카드에 발생 날짜가 없음: ${foot}`);
      assert.match(foot, /2번 게이트 앞 벤치/, `카드에 직접 적은 장소가 없음: ${foot}`);
      await lostCard.click();
      await page.waitForURL(/\/community\/[^/]+$/);
      await page.getByText("2번 게이트 앞 벤치").first().waitFor();
      await page.getByLabel("수정·삭제 비밀번호").fill("1234");
      await page.getByRole("button", { name: "삭제", exact: true }).click();
      await page.waitForURL(base + "/");
    }

    // 마지막 삭제 뒤에는 메인 지도로 돌아와 있다. 빈 화면을 찍지 않도록 다시 연다.
    // 지도가 다 뜨기 전에 누르면 탭 상태가 되돌아가므로 canvas 부터 기다린다.
    await page.locator("canvas").waitFor();
    if (!(await dialog.isVisible()))
      await page.getByRole("button", { name: "커뮤니티", exact: true }).click();
    await dialog.waitFor();
    await page.waitForTimeout(400);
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
