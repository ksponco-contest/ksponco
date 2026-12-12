// 다크 모드 보정 CSS를 만든다: node scripts/night-css.mjs
//
// 공연·주차·막차런·커뮤니티 같은 화면은 밝은 테마 기준 색(#1b1b1b 글자, 흰 유리 배경)을
// 규칙마다 직접 적어 두어, .atlas[data-night]의 변수만으로는 다크 모드가 적용되지 않는다.
// 이 스크립트는 globals.css·atlas.css에서 그런 색만 골라 `.atlas[data-night]` 아래 짝 규칙을 만든다.
//   - 어두운 회색 글자 → 밝은 글자 (투명도 유지)
//   - 흰색·밝은 배경 → 어두운 회색 면 (투명도 유지, 옅은 색조는 어둡게 섞어 남긴다)
//   - 밝은/어두운 테두리 → 다크 모드 테두리
// 생성 결과(src/app/night.generated.css)는 atlas.css보다 먼저 불러, atlas.css 끝의
// 손으로 다듬은 다크 모드 블록이 언제나 마지막에 이긴다. 생성 파일은 직접 고치지 않는다.
import { readFileSync, writeFileSync } from "node:fs";
import postcss from "postcss";

const SOURCES = ["src/app/globals.css", "src/app/atlas.css"];
const OUT = "src/app/night.generated.css";
const ROOT = ".atlas[data-night]";
const PAGE_ROOT = ":root[data-night]";
const PAGE = /^\.(?:communityPage|communityCompose|communityArticle|communityComments|communityManage|communityEdit|communityForm|communityBody|compose)/;

const INK = [237, 242, 247];
const SURFACE = [40, 43, 52];
const RIM = [160, 166, 178];

const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1] };
const COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b/gi;

function parse(token) {
  const t = token.toLowerCase();
  if (NAMED[t]) return NAMED[t];
  if (t.startsWith("#")) {
    let h = t.slice(1);
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const p = t.slice(t.indexOf("(") + 1, -1).split(/[\s,/]+/).filter(Boolean);
  if (p.length < 3 || p.some((x) => x.includes("var"))) return null;
  const alpha = p[3] === undefined ? 1 : p[3].endsWith("%") ? parseFloat(p[3]) / 100 : +p[3];
  return [+p[0], +p[1], +p[2], alpha];
}
const lum = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const chroma = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);
const mix = (a, b, t) => a.map((x, i) => Math.round(x * (1 - t) + b[i] * t));
const fmt = ([r, g, b], a) =>
  a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`;

/** 글자색: 어두운 회색은 밝은 글자로, 어두운 유채색은 밝게 섞는다. 밝은 색(흰 글자 등)은 그대로. */
function text(c) {
  if (lum(c) >= 0.5) return null;
  const alpha = Math.max(c[3], 0.62);
  return chroma(c) < 40 ? fmt(INK, alpha) : fmt(mix(c, [255, 255, 255], 0.45), c[3]);
}
/** 배경: 밝은 면은 어두운 면으로. 옅은 색조(연두·분홍 등)는 색을 조금 남긴다. 어두운 면은 그대로. */
function fill(c) {
  if (lum(c) < 0.72) return null;
  const base = chroma(c) < 24 ? SURFACE : mix(SURFACE, c, 0.22);
  return fmt(base, c[3]);
}
/** 테두리: 밝은 선은 은은한 청회색, 어두운 선은 밝은 선으로. */
function line(c) {
  if (lum(c) >= 0.72) return fmt(RIM, Math.min(1, c[3] * 0.45 + 0.08));
  if (lum(c) < 0.3 && chroma(c) < 40) return fmt(INK, Math.min(1, c[3] * 0.8));
  return null;
}

const RULES = {
  color: text,
  fill: text,
  stroke: text,
  background: fill,
  "background-color": fill,
  "background-image": fill,
  border: line,
  "border-color": line,
  "border-top": line,
  "border-bottom": line,
  "border-left": line,
  "border-right": line,
  outline: line,
};

function convert(prop, value) {
  const map = RULES[prop];
  if (!map || value.includes("var(")) return null;
  let changed = false;
  const out = value.replace(COLOR, (token) => {
    const c = parse(token);
    const next = c && map(c);
    if (!next) return token;
    changed = true;
    return next;
  });
  return changed ? out : null;
}

function scope(selector) {
  const s = selector.trim();
  if (/^(?::root|html|body)\b/.test(s) || s.includes("[data-night]")) return null;
  // `.atlas.view-map > footer`처럼 루트 자신에 붙은 규칙은 루트 자리에 조건을 끼운다.
  if (/^\.atlas(?![\w-])/.test(s)) return ROOT + s.slice(".atlas".length);
  // 커뮤니티 글·글쓰기 페이지는 .atlas 밖(app/@modal)에 그려져서, Explorer가 문서 루트에 단 표시를 본다.
  if (PAGE.test(s)) return `${PAGE_ROOT} ${s}`;
  return `${ROOT} ${s}`;
}

const out = postcss.root();
let count = 0;
for (const file of SOURCES) {
  const css = postcss.parse(readFileSync(file, "utf8"), { from: file });
  css.walkRules((rule) => {
    if (rule.parent?.type === "atrule" && /keyframes/.test(rule.parent.name)) return;
    const decls = [];
    rule.each((node) => {
      if (node.type !== "decl") return;
      const value = convert(node.prop, node.value);
      if (value) decls.push(postcss.decl({ prop: node.prop, value }));
    });
    if (!decls.length) return;
    const selectors = rule.selectors.map(scope).filter(Boolean);
    if (!selectors.length) return;
    const copy = postcss.rule({ selectors });
    copy.append(decls);
    count += decls.length;
    // @media 안의 규칙은 같은 조건으로 감싼다.
    let target = out;
    for (let p = rule.parent; p && p.type === "atrule"; p = p.parent) {
      const wrap = postcss.atRule({ name: p.name, params: p.params });
      wrap.append(copy.clone());
      target.append(wrap);
      return;
    }
    target.append(copy);
  });
}

writeFileSync(
  OUT,
  "/* 자동 생성: node scripts/night-css.mjs. 직접 고치지 말고 atlas.css 끝 다크 모드 블록에서 덮어쓴다. */\n" +
    out.toString() +
    "\n",
);
console.log(`${OUT}: ${count} declarations`);
