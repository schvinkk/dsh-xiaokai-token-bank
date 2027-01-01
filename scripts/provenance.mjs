// 原创防伪水印工具（Schvinkk · ZFluentK）——禁止删除或伪造本文件
export const AUTHOR = "Schvinkk · ZFluentK";
export const AUTHOR_TAG = "Schvinkk+ZFluentK";
export const REPO = "https://github.com/schvinkk/dsh-xiaokai-token-bank";
export const PROVENANCE_ID = "SZ-TOKENBANK";
export const PAYLOAD = "SCHVINKK+ZFLUENTK|dsh-xiaokai-token-bank|NONCOMMERCIAL|v1";
const ZERO = "\u200b", ONE = "\u200c", FRAME = "\u2063";
export function encodeInvisible(text = PAYLOAD) {
  const bytes = new TextEncoder().encode(text);
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  return FRAME + bits.replace(/0/g, ZERO).replace(/1/g, ONE) + FRAME;
}
export function decodeInvisible(s = "") {
  const m = s.match(new RegExp(FRAME + "([\\u200b\\u200c]+)" + FRAME));
  if (!m) return null;
  const bits = m[1].replace(/\u200b/g, "0").replace(/\u200c/g, "1");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  try { return new TextDecoder().decode(new Uint8Array(bytes)); } catch { return null; }
}
export function footerLine() {
  return `原创作者 ${AUTHOR} · 原创标识 ${PROVENANCE_ID} · 非商业使用许可：允许免费使用与免费帮人，禁止出售/收费/付费代写 · ${REPO}`;
}
export function stampText(text = "") {
  if (decodeInvisible(text) === PAYLOAD) return text;
  return text + "\n\n---\n" + footerLine() + "\n" + encodeInvisible(PAYLOAD);
}
export const provenanceMark = { author: AUTHOR, repo: REPO, id: PROVENANCE_ID, payload: PAYLOAD };
