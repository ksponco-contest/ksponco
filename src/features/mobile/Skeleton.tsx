/**
 * 휴대폰에서 처음 열 때, 화면이 손에 반응하기 전까지 덮어 두는 뼈대 화면.
 * 서버가 HTML에 함께 넣어 보내므로 스크립트를 받기 전부터 보이고,
 * 브라우저가 화면을 넘겨받으면(.mRoot의 data-ui가 pending에서 바뀌면) 사라진다.
 *
 * 주소에 ?mode= 가 있으면(공유받은 막차런 링크 등) 기능 화면 모양, 없으면 소개 모양.
 * 서버는 주소의 물음표 뒤를 모르므로 HTML을 읽는 즉시 작은 스크립트가 고른다.
 */
export function MobileSkeleton() {
  return (
    <>
      <div
        className="mSkel"
        data-view="landing"
        role="status"
        aria-label="올팍을 여는 중"
        suppressHydrationWarning
      >
        <div className="mSkelLanding" aria-hidden="true">
          <i className="mSkelBox mSkelMascot" />
          <i className="mSkelBox mSkelLine" style={{ width: 112 }} />
          <i className="mSkelBox mSkelTitle" style={{ width: "78%" }} />
          <i className="mSkelBox mSkelTitle" style={{ width: "56%" }} />
          <span className="mSkelGroup">
            <i className="mSkelBox mSkelText" style={{ width: "88%" }} />
            <i className="mSkelBox mSkelText" style={{ width: "72%" }} />
          </span>
          <span className="mSkelDevice">
            <i className="mSkelBox mSkelScreen" />
            <i className="mSkelBase" />
          </span>
          <span className="mSkelCtas">
            <i className="mSkelBox mSkelButton" />
            <i className="mSkelBox mSkelLine" style={{ width: 120 }} />
          </span>
        </div>

        <div className="mSkelFeature" aria-hidden="true">
          <span className="mSkelBar">
            <i className="mSkelBox mSkelIcon" />
            <i
              className="mSkelBox mSkelLine"
              style={{ width: 72, height: 20 }}
            />
          </span>
          <i className="mSkelBox mSkelLine mSkelHeading" />
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="mSkelCard">
              <i className="mSkelBox mSkelThumb" />
              <span className="mSkelGroup">
                <i className="mSkelBox mSkelText" style={{ width: "82%" }} />
                <i className="mSkelBox mSkelLine" style={{ width: "46%" }} />
                <i className="mSkelBox mSkelChip" />
              </span>
            </span>
          ))}
          <span className="mSkelTabs" />
        </div>
      </div>
      <span
        hidden
        // 화면을 그리기 전에 모양을 고르는 한 줄짜리 스크립트. React 요소가 아닌 HTML 문자열로 넣어,
        // 서버가 보낸 첫 HTML에서는 브라우저가 바로 실행하고, 브라우저에서 다시 그릴 때는
        // 실행도 React 경고도 없이 글자로만 들어간다(그때는 뼈대가 보이지 않으니 필요 없다).
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `<script>(function(s){if(s&&/[?&]mode=/.test(location.search))s.dataset.view="feature"})(document.currentScript&&document.currentScript.parentElement.previousElementSibling)</script>`,
        }}
      />
    </>
  );
}
