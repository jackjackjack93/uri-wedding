"use strict";
/* ---------- 도구 ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const dayDiff = s => { const [y, m, d] = s.slice(0, 10).split("-").map(Number), [a, b, c] = today().split("-").map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(a, b - 1, c)) / 864e5); };
const dday = s => { const n = dayDiff(s); return n === 0 ? "오늘" : n > 0 ? `D-${n}` : `${-n}일 지남`; };
const when = s => { if (!s) return ""; const [y, m, d] = s.slice(0, 10).split("-").map(Number); const t = s.slice(11, 16);
  return `${y === new Date().getFullYear() ? "" : y + "년 "}${m}월 ${d}일(${"일월화수목금토"[new Date(y, m - 1, d).getDay()]})${t ? " " + t : ""}`; };
const won = n => { n = Math.round(n || 0); const neg = n < 0 ? "-" : ""; n = Math.abs(n); if (n < 10000) return neg + n.toLocaleString("ko-KR") + "원"; const e = Math.floor(n / 1e8), r = n - e * 1e8, m = Math.floor(r / 1e4), w = r % 1e4; if (!e && w && w % 1000 === 0) return neg + (n / 1e4).toLocaleString("ko-KR") + "만원"; return neg + [e && e + "억", m && m.toLocaleString("ko-KR") + "만", w && w.toLocaleString("ko-KR")].filter(Boolean).join(" ") + "원"; };
/* "1100만", "11만 x 300", "(8만+3천)*250", "1억 2천만", "3300만 * 10%" 를 읽는다. 잘못된 식은 null. */
function calc(src) {
  const s = String(src).replace(/[\s,원명₩]/g, "").replace(/[x×✕X]/g, "*").replace(/÷/g, "/").replace(/−/g, "-"); let i = 0;
  if (!s) return null;
  const U = { "천만": 1e7, "백만": 1e6, "억": 1e8, "만": 1e4, "천": 1e3, "백": 100 };
  const fail = () => { throw 0; };
  const lit = () => { let sum = 0, any = false; for (;;) { const m = /^(\d+(?:\.\d+)?|\.\d+)(천만|백만|억|만|천|백)?/.exec(s.slice(i)); if (!m) break; any = true; i += m[0].length; sum += +m[1] * (m[2] ? U[m[2]] : 1); if (!m[2]) break; } if (!any) fail(); if (s[i] === "%") { i++; sum /= 100; } return sum; };
  const fac = () => { if (s[i] === "-") { i++; return -fac(); } if (s[i] === "+") { i++; return fac(); } if (s[i] === "(") { i++; const v = exp(); if (s[i] !== ")") fail(); i++; return v; } return lit(); };
  const term = () => { let v = fac(); while (s[i] === "*" || s[i] === "/") { const o = s[i++], b = fac(); if (o === "/" && !b) fail(); v = o === "*" ? v * b : v / b; } return v; };
  const exp = () => { let v = term(); while (s[i] === "+" || s[i] === "-") { const o = s[i++], b = term(); v = o === "+" ? v + b : v - b; } return v; };
  try { const v = exp(); return i === s.length && isFinite(v) ? Math.round(v) : null; } catch { return null; }
}
const isExpr = s => /[+*/x×÷()%]|.-/.test(String(s).replace(/\s/g, ""));
const has = v => v !== undefined && v !== null && v !== "";
const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "";
const pic = x => /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(x?.photo || "") ? x.photo : "";
/* 고른 사진을 640px 안쪽 JPEG로 줄인다. 사진은 두 사람 기록에만 저장되고 공개 저장소에는 올라가지 않는다. */
const shrink = file => new Promise((ok, no) => { const u = URL.createObjectURL(file), im = new Image(); im.onerror = () => { URL.revokeObjectURL(u); no(); }; im.onload = () => { const k = Math.min(1, 640 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL("image/jpeg", .84)); }; im.src = u; });
const newId = t => t + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- 저장: 이 기기 또는 Firebase ---------- */
const KEY = "uri-wedding-items";
let items = {}, cloud = null, state = "local"; // local | nokey | loading | cloud | error
let cloudReady = false, cloudError = "";
const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const writeLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { toast("이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요."); } };
const list = t => Object.values(items).filter(x => x.type === t).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const settings = () => items.settings || {};
const cloudFail = e => toast(e && e.code === "permission-denied" ? "저장 권한이 없어요. 우리 둘 링크로 다시 열어 주세요." : "저장하지 못했어요. 다시 시도해 주세요.");
function put(id, patch) {
  const p = { ...patch, id, updatedAt: Date.now() };
  if (cloud) { cloud.set(id, p).catch(cloudFail); return; }
  items[id] = { ...items[id], ...p }; writeLocal(); render();
}
function del(id) {
  const old = items[id]; if (!old) return;
  if (cloud) cloud.del(id).catch(cloudFail); else { delete items[id]; writeLocal(); render(); }
  toast("삭제했어요.", "되돌리기", () => put(id, old));
}
/* 여러 기록을 한 번에 저장한다. 값이 null이면 지운다. */
function many(rows) {
  const now = Date.now(), R = rows.map(([id, p]) => [id, p && { ...p, id, updatedAt: now }]);
  if (cloud) { cloud.many(R).catch(cloudFail); return; }
  R.forEach(([id, p]) => { if (p) items[id] = { ...items[id], ...p }; else delete items[id]; }); writeLocal(); render();
}
/* 로그인 대신 두 사람만 아는 링크(?k=비밀 코드)로 연다. 코드는 공개 저장소에 넣지 않는다. */
const ROOM = "uri-wedding-room";
const okKey = k => /^[a-f0-9]{40}$/.test(k || "") ? k : "";
function findKey() {
  const k = okKey(new URLSearchParams(location.search).get("k"));
  try { if (k) localStorage.setItem(ROOM, k); return k || okKey(localStorage.getItem(ROOM)); } catch { return k; }
}
async function startCloud(cfg) {
  const key = findKey();
  if (!key) { state = "nokey"; return render(); }
  state = "loading"; render();
  try {
    const v = "https://www.gstatic.com/firebasejs/11.1.0/firebase-";
    const [A, F] = await Promise.all([import(v + "app.js"), import(v + "firestore.js")]);
    const db = F.initializeFirestore(A.initializeApp(cfg), { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
    const at = id => F.doc(db, "rooms", key, "items", id);
    cloud = { set: (id, p) => F.setDoc(at(id), p, { merge: true }), del: id => F.deleteDoc(at(id)),
      many: R => Promise.all(Array.from({ length: Math.ceil(R.length / 400) }, (_, i) => { const b = F.writeBatch(db); R.slice(i * 400, i * 400 + 400).forEach(([id, p]) => p ? b.set(at(id), p, { merge: true }) : b.delete(at(id))); return b.commit(); })) };
    F.onSnapshot(F.collection(db, "rooms", key, "items"), { includeMetadataChanges: true }, s => {
      items = {}; s.forEach(d => { items[d.id] = d.data(); });
      cloudReady = !s.metadata.fromCache; state = "cloud"; render();
    }, e => {
      cloud = null; state = "error";
      if (e.code === "permission-denied") { try { localStorage.removeItem(ROOM); } catch {} state = "nokey"; cloudError = "링크가 맞지 않아요. 링크 전체를 다시 확인해 주세요."; }
      else cloudError = "기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.";
      render();
    });
  } catch { state = "error"; cloudError = "공유 저장소에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요."; render(); }
}

/* ---------- 기준 정보 ---------- */
const STATUS = ["접수 전", "접수함", "상담 예정", "상담 완료", "계약", "제외"];
const KINDS = ["스튜디오", "드레스", "메이크업", "패키지", "기타"], SDM_STATUS = ["알아보는 중", "상담 예정", "계약", "제외"];
const WORK = { "스튜디오": "촬영", "드레스": "피팅", "메이크업": "메이크업" };
const SDM_ASK = { "스튜디오": ["원본과 수정본 파일값이 견적에 들어 있나요?", "앨범 쪽수와 액자를 늘리면 얼마가 더 드나요?", "야간이나 야외 촬영은 추가 비용이 있나요?"], "드레스": ["피팅비는 얼마이고, 계약하면 돌려받나요?", "촬영과 본식에 몇 벌씩 입을 수 있나요?", "헬퍼 비용과 고급 라인 추가금은 얼마인가요?"], "메이크업": ["원장님을 지정하면 얼마가 더 드나요?", "이른 시간에 시작하면 추가 비용이 있나요?", "양가 부모님 메이크업은 얼마인가요?"], "패키지": ["패키지에 들어 있는 업체를 바꿀 수 있나요?", "견적에서 빠진 추가 비용은 무엇인가요?", "취소하거나 날짜를 바꾸면 얼마를 돌려받나요?"] };
const CATS = { cost: ["식장", "스드메", "예복과 한복", "예물과 예단", "신혼여행", "신혼집과 혼수", "청첩장", "기타"],
  todo: ["식장", "스드메", "예복과 한복", "예물과 예단", "신혼여행", "신혼집과 혼수", "청첩장", "기타"],
  event: ["상담", "투어", "계약", "피팅", "촬영", "가족", "기타"] };
/* 하객: 그룹은 신랑과 신부가 따로 가진다. 불참은 예상 인원에서 뺀다. */
const SIDES = ["신랑", "신부"], SCOL = { "신랑": "#1a76cc", "신부": "#a797ee" }, GGROUPS = ["가족", "친척", "친구", "직장", "부모님 지인"], RSVP = ["미정", "참석", "불참"];
const guestsOf = s => list("guest").filter(x => (x.side || SIDES[0]) === s), gName = x => x.group || "기타", heads = a => a.reduce((n, x) => n + (x.rsvp === "불참" ? 0 : +x.count || 1), 0);
const sideGroups = s => { const hid = settings().guestHide || []; return [...new Set([...GGROUPS.filter(g => !hid.includes(s + ":" + g)), ...list("cat").filter(c => c.group === "guest-" + s).map(c => c.name), ...guestsOf(s).map(gName)])]; };
/* "홍길동, 외가 10명"을 이름과 인원으로 나눈다. */
const readNames = t => t.split(/[,，、\n\t]+/).map(x => x.trim()).filter(Boolean).map(x => { const m = /^(.+?)\s*(\d{1,3})\s*명$/.exec(x); return m && +m[2] ? { name: m[1].slice(0, 40), count: +m[2] } : { name: x.slice(0, 40), count: 1 }; });
function addGuests(side, rows, extra = []) { const now = Date.now(); many(rows.map((x, i) => [newId("guest") + i, { type: "guest", side, group: x.group, name: x.name, count: x.count, rsvp: RSVP[0], createdAt: now + i }]).concat(extra)); }
/* 시트에서 복사한 표를 읽는다. 첫 줄은 그룹 이름, 그 아래는 사람 이름. 이미 있는 이름은 뺀다. */
function readSheet(text, side) {
  const R = text.replace(/\r/g, "").split("\n").map(l => l.split("\t").map(c => c.trim().replace(/^"|"$/g, ""))).filter(r => r.some(Boolean)), h = R[0] || [], seen = new Set(guestsOf(side).map(x => gName(x) + "\n" + x.name)); let dup = 0, lost = 0; const rows = [];
  for (let c = 0; c < Math.max(0, ...R.map(r => r.length)); c++) R.slice(1).forEach(r => { if (!r[c]) return; if (!h[c]) { lost++; return; } const x = readNames(r[c].replace(/,/g, " "))[0]; if (!x) return; const g = h[c].slice(0, 20), k = g + "\n" + x.name; if (seen.has(k)) { dup++; return; } seen.add(k); rows.push({ ...x, group: g }); });
  return { rows, dup, lost, groups: [...new Set(rows.map(x => x.group))] };
}
const cats = g => g === "guest" ? [...new Set(SIDES.flatMap(sideGroups))] : [...new Set([...CATS[g], ...list("cat").filter(c => c.group === g).map(c => c.name)])];
const people = () => ["함께", settings().groom || "신랑", settings().bride || "신부"];
const WHO = ["함께", "신랑", "신부"], whoName = w => people()[Math.max(0, WHO.indexOf(w))];
/* 한국소비자원 참가격, 2026년 10월, 서울(강남), 표본 731건 */
const MARKET = { rent: "750만원", rentR: "500만~940만원", meal: "8.8만원", mealR: "7.8만~10만원", guarantee: "200명", guaranteeR: "180~250명", url: "https://www.price.go.kr/tprice/portal/wedding/areaStatisticDetailWH.do" };

const COL = { rent: "#1a76cc", deco: "#a797ee", meal: "#6cb8fb", drink: "#7fd0a3", extra: "#f2c14e", vat: "#8a9bb0" };
function quote(v) {
  const g = +v.guarantee || 0, miss = [];
  const one = (k, n, inc) => { if (!has(v[k])) miss.push(n); return { k, n, a: has(v[k]) ? +v[k] : null, f: v[k] === 0 ? inc : "" }; };
  const per = (k, n, inc) => { const l = one(k, n, inc); if (l.a) { l.f = g ? `${won(l.a)} × ${g}명` : `1인당 ${won(l.a)}`; l.a = g ? l.a * g : null; } return l; };
  const L = [one("rent", "대관료", ""), one("deco", "연출과 꽃장식", "대관료에 포함"), per("meal", "식대", ""), per("drink", "음료와 주류", "식대에 포함"),
    ...(v.extras || []).filter(x => x.amount).map(x => ({ k: "extra", n: x.name || "기타", a: x.per === "1인당" ? x.amount * g : +x.amount, f: x.per === "1인당" ? `${won(x.amount)} × ${g}명` : isExpr(x.s || "") ? x.s : "" }))];
  if (!g) miss.push("보증인원");
  const base = L.reduce((s, l) => s + (l.a || 0), 0); if (v.vat === "별도") L.push({ k: "vat", n: "부가세", a: Math.round(base * .1), f: `${won(base)} × 10%` });
  const total = L.reduce((s, l) => s + (l.a || 0), 0), pos = L.filter(l => l.a > 0), ps = pos.reduce((s, l) => s + l.a, 0);
  let left = 100; pos.forEach(l => { l.x = l.a / ps * 100; l.p = Math.floor(l.x); left -= l.p; }); [...pos].sort((a, b) => (b.x - b.p) - (a.x - a.p)).slice(0, left).forEach(l => l.p++);
  return { L, total, pos, miss };
}
/* 상담 질문: [열쇠, 질문, 알아 둘 점, 식장 양식의 칸]. 칸이 있으면 답을 그 칸에 적어 비용 계산과 이어지고, 없으면 식장 기록의 q_열쇠에 답, k_열쇠에 물어봤는지를 저장한다. */
const ASKS = [
  ["금액과 날짜", [
    ["rent", "대관료는 얼마이고, 날짜와 시간대에 따라 얼마나 달라지나요?", "", "rent"], ["meal", "식대는 1인당 얼마인가요?", "", "meal"], ["guarantee", "최소 보증인원은 몇 명인가요?", "", "guarantee"], ["deco", "연출료와 꽃장식은 대관료에 포함인가요, 별도인가요?", "", "deco"], ["deposit", "계약금은 얼마인가요?", "표준약관에서는 예식비용의 10%를 넘지 않게 정해 두었어요.", "deposit"], ["openDates", "원하는 시기에 남은 날짜와 시간은 언제인가요?", "", "openDates"]]],
  ["계약과 결제", [
    ["c1", "계약금과 잔금은 각각 언제까지 내나요?", "표준약관의 잔금 시점은 예식이 끝난 직후예요. 먼저 내야 하는 곳이면 자금 일정을 맞춰 두세요."],
    ["c2", "계약금은 언제까지 전액 돌려받을 수 있나요?", "소비자분쟁해결기준으로는 계약하고 15일 안에 철회하면 전액 돌려받아요. 식장 약관이 다를 수 있으니 계약서에 적어 달라고 하세요."],
    ["c3", "취소하거나 날짜를 바꾸면 위약금이 얼마인가요?", "우리 사정으로 취소할 때의 기준은 이래요. 150일 전까지 계약금 환급, 60일 전까지 총비용의 10%, 30일 전까지 20%, 29~10일 전 40%, 9~1일 전 50%, 당일 70%. 계약서가 이보다 불리한지 비교하세요."],
    ["c4", "날짜나 인원을 바꾸면 추가 비용이 있나요?", "몇 번까지 바꿀 수 있는지, 성수기로 옮기면 얼마가 더 드는지도 물어보세요."],
    ["c5", "식장 사정으로 취소되거나 바뀌면 어떻게 보상하나요?", "기준으로는 29일 전부터 당일까지는 계약금 환급에 총비용의 70% 배상이에요. 계약서에도 있는지 보세요."],
    ["c6", "천재지변이나 감염병이 생기면 어떻게 되나요?", "1급 감염병이어도 늘 위약금이 없는 건 아니에요. 시설 폐쇄처럼 예식을 못 하게 되면 전액 환급, 인원 제한이나 권고 단계면 위약금 감경이 기준이에요."],
    ["c7", "현금으로 내면 할인이 있나요?", "할인을 받더라도 현금영수증은 꼭 챙기세요."],
    ["c8", "상담에서 들은 내용을 계약서에 적어 주나요?", "할인과 서비스는 말로만 들으면 나중에 확인할 방법이 없어요."]]],
  ["비용", [
    ["vat", "식대에 부가세가 포함됐나요?", "7만원 식대도 부가세가 별도면 7만 7천원이 돼요.", "vat"],
    ["b2", "봉사료도 포함된 금액인가요?", "부가세와 따로 붙는 곳이 있으니 마지막에 내는 금액으로 비교하세요."],
    ["drink", "음료와 주류는 식대에 포함인가요?", "맥주, 소주, 탄산음료 중 어디까지인지, 마신 만큼 내는지 인원수로 내는지도 확인하세요.", "drink"],
    ["b4", "인원이 늘면 1인당 얼마를 더 내나요?", "처음 계약한 식대보다 비싸게 받는 곳도 있어요."],
    ["b5", "메뉴를 올리면 1인당 얼마가 더 드나요?", "보증인원 전체에 곱해져요. 300명이면 5천원만 올려도 150만원이에요."],
    ["b6", "견적에 없는 추가 비용은 무엇인가요?", "케이크 커팅이나 부케 보관처럼 작은 항목까지 전체 목록을 받아 두세요."]]],
  ["보증인원과 식사", [
    ["g1", "보증인원은 언제까지 확정하나요?", "보통 예식 3~4주 전이에요. 늦게까지 바꿀 수 있을수록 유리해요."],
    ["g2", "보증인원을 줄일 수 있나요? 몇 명까지 되나요?", "하객이 예상보다 적을 때 손해가 여기서 갈려요."],
    ["g3", "계약서에 적힌 보증인원이 기준인가요?", "상담에서 들은 숫자와 계약서 숫자가 같은지 보세요."],
    ["g4", "보증인원을 넘긴 하객도 식대가 같나요?", "넘긴 인원의 단가도 계약서에 적어 두면 안전해요."],
    ["g5", "안 온 하객 몫은 환불이나 다른 것으로 받을 수 있나요?", "답례품이나 도시락으로 바꿔 주는 곳이 있는지 물어보세요."],
    ["g6", "실제 식사 인원은 어떻게 세나요?", "식권으로 세는지 입장할 때 세는지에 따라 청구 인원이 달라져요."],
    ["g7", "보증인원보다 적게 오면 음식을 포장해 주나요?", "포장해 주는 메뉴와 양도 함께 확인하세요."],
    ["g8", "식사 시간에 제한이 있나요?", "다음 예식 때문에 일찍 마감하면 하객이 급하게 먹게 돼요."],
    ["g9", "음식은 계속 채워 주나요?", "인기 메뉴도 끝까지 나오는지 물어보세요."]]],
  ["소인과 특별식", [
    ["k1", "소인은 몇 살까지인가요?", "식장마다 기준이 달라요. 기준 나이가 낮으면 어른 식대를 내는 아이가 늘어요."],
    ["k2", "소인 요금은 얼마이고, 보증인원에 들어가나요?", "보증인원에 들어가면 채워야 할 인원이 줄어요."],
    ["k3", "영유아도 식대를 내나요?", "아기까지 인원에 넣는 곳이 있으니 무료 나이를 확인하세요."],
    ["k4", "알레르기나 채식 식사를 준비해 주나요?", "해당하는 하객이 있으면 언제까지 알려야 하는지도 물어보세요."]]],
  ["시식과 메뉴", [
    ["m1", "시식은 무료인가요? 몇 명까지 되나요?", "두 명까지만 되는 곳이 있어서 부모님과 함께 가려면 미리 확인해야 해요."],
    ["m2", "시식 메뉴와 예식 날 메뉴가 같나요?", "다르다면 무엇이 빠지는지 물어보세요."],
    ["m3", "메뉴를 바꾸거나 뺄 수 있나요?", "가족이 못 먹는 음식이 있을 때 필요해요."],
    ["m4", "계절에 따라 메뉴가 바뀌나요?", "예식하는 계절에 나오는 메뉴로 확인하세요."]]],
  ["대관 범위", [
    ["r1", "대관료에 들어 있는 항목은 모두 무엇인가요?", "사회자, 음향, 조명, 폐백실, 피로연장이 들어 있는지 하나씩 확인하세요."],
    ["r2", "꼭 써야 하는 옵션이 있나요?", "표준약관은 드레스, 화장, 촬영 같은 서비스를 예식장 이용 조건으로 걸지 못하게 해요."],
    ["r3", "안 쓰는 옵션은 금액에서 빼 주나요?", "폐백실처럼 쓰지 않을 항목부터 말해 보세요."],
    ["r4", "대관 시간을 넘기면 얼마를 더 내나요?", "30분 단위인지 1시간 단위인지도 확인하세요."]]],
  ["예식 진행", [
    ["p1", "예식 시간은 정확히 몇 분인가요?", "보통 50~60분이에요. 앞뒤 예식과 간격이 짧으면 준비와 촬영이 빠듯해요."],
    ["p2", "앞뒤 예식 하객과 동선이 겹치나요?", "로비와 식당에서 섞이는지, 가능하면 예식이 있는 날 직접 보세요."],
    ["p3", "앞 예식이 늦어져 우리 예식이 밀리면 어떻게 하나요?", "추가 비용이 붙는지, 늦어진 만큼 보상이 있는지 물어보세요."],
    ["p4", "신부대기실은 우리만 쓰나요?", "몇 시부터 몇 시까지 쓸 수 있는지도 확인하세요."],
    ["p5", "신랑신부 전용 화장실이 있나요?", "드레스를 입고 움직이는 거리를 직접 걸어 보세요."],
    ["p6", "리허설을 할 수 있나요? 비용이 있나요?", "당일에 하는지 다른 날에 하는지에 따라 비용이 다를 수 있어요."]]],
  ["연출과 꽃", [
    ["d1", "기본 꽃장식은 어디까지 포함인가요?", "포함이라도 양이 적을 수 있으니 실제 예식 사진으로 확인하세요."],
    ["d2", "생화와 조화는 각각 얼마나 쓰나요?", "생화로 바꿀 때 드는 비용도 함께 물어보세요."],
    ["d3", "버진로드와 포토테이블 꽃도 포함인가요?", "사진에 많이 나오는 자리라 빠져 있으면 추가하게 되기 쉬워요."],
    ["d4", "예식이 끝나면 꽃을 가져갈 수 있나요?", "안 되는 곳도 많아요."],
    ["d5", "플라워샤워나 버블머신은 얼마인가요?", "포함된 횟수와 수량까지 물어보세요."]]],
  ["촬영과 외부업체", [
    ["o1", "외부 스냅이나 영상 업체를 부를 수 있나요?", "막는 곳이 있으니 마음에 둔 작가가 있으면 계약 전에 확인하세요."],
    ["o2", "외부업체 반입비는 얼마인가요?", "10만~30만원 넘게 받는 곳도 있어서 예산에 넣어 두어야 해요."],
    ["o3", "꼭 써야 하는 지정업체가 있나요?", "있다면 결과물 사진과 가격을 먼저 받아 보세요."],
    ["o4", "지정업체를 쓰면 할인이 있나요?", "외부업체 가격에 반입비를 더한 금액과 비교하세요."],
    ["o5", "예식이 끝나고 홀에서 더 찍을 수 있나요?", "몇 분까지 되는지, 비용이 드는지 물어보세요."],
    ["o6", "외부업체가 들어오는 시간이나 자리에 제한이 있나요?", "들은 내용은 작가님께 미리 전해 주세요."]]],
  ["주차와 교통", [
    ["parking", "주차는 몇 대까지 되나요?", "같은 시간에 예식이 몇 건 있는지도 함께 봐야 해요.", "parking"],
    ["parkingFee", "하객 무료 주차는 몇 시간인가요?", "2시간이면 식사까지 하고 나올 때 넘기 쉬워요.", "parkingFee"],
    ["t3", "혼주 차는 종일 무료인가요?", "몇 대까지 되는지도 확인하세요."],
    ["t4", "무료 시간을 넘기면 하객이 얼마를 내나요?", "우리가 대신 낼 수 있는지도 물어보세요."],
    ["t5", "우리 예식 시간에 많이 붐비나요?", "낮 12시부터 2시 사이는 주차와 식당이 가장 붐벼요."],
    ["t6", "셔틀버스나 교통 안내가 있나요?", "어르신 하객이 많으면 특히 중요해요."]]],
  ["기타", [
    ["e1", "식권은 어떤 방식으로 주나요?", "남은 식권을 어떻게 정산하는지도 확인하세요."],
    ["e2", "당일에 계약하면 어떤 혜택이 있나요?", "혜택은 계약서에 적어 두고, 마음이 급해지면 하루 더 생각해도 돼요."],
    ["e3", "화환을 받을 수 있나요?", "안 되는 곳이면 하객에게 미리 알려야 해요."],
    ["e4", "이젤과 액자를 빌려주나요? 비용이 있나요?", "포토테이블에 놓을 수 있는 개수도 물어보세요."]]]];
const askList = () => { const mine = list("ask"); return ASKS.map(([g, q]) => [g, [...q.map(([k, t, tip, f]) => ({ k, t, tip, f })), ...mine.filter(x => x.group === g).map(x => ({ k: x.id, t: x.name, mine: 1 }))]]); };
const askVal = (v, q) => { const x = q.f ? v[q.f] : v["q_" + q.k]; if (!q.f || !has(x)) return x || ""; if (q.f === "vat") return x === "확인 전" ? "" : x; if (["rent", "meal", "deposit"].includes(q.f)) return won(x); if (q.f === "guarantee") return x + "명"; if (q.f === "deco") return +x ? won(x) : "대관료에 포함"; if (q.f === "drink") return +x ? "1인당 " + won(x) : "식대에 포함"; return x; };
const askDone = (v, q) => !!askVal(v, q) || !q.f && !!v["k_" + q.k];
const askCount = v => { const a = askList().flatMap(x => x[1]); return [a.filter(q => askDone(v, q)).length, a.length]; };

/* ---------- 입력 양식 ---------- */
const venueOpts = () => [["", "연결 안 함"], ...list("venue").map(v => [v.id, v.name])];
const FORMS = {
  venue: { title: "식장", fields: () => [
    ["name", "식장 이름", "text", 1], ["status", "진행 상태", STATUS],
    ["#", "상담"], ["applyOn", "상담 접수하는 날", "date"], ["consultAt", "상담 예정일과 시간", "datetime-local"], ["phone", "전화번호", "tel"], ["hours", "상담 가능 시간", "text"], ["link", "예약 또는 홈페이지 주소", "url"],
    ["#", "비용"], ["quote", "금액 출처", ["인터넷 참고가", "직접 계산", "상담 견적", "계약 금액"]], ["rent", "대관료", "won"], ["deco", "연출료와 꽃장식(대관료에 포함이면 0)", "won"], ["meal", "식대, 1인당", "won"], ["drink", "음료와 주류, 1인당(식대에 포함이면 0)", "won"], ["guarantee", "보증인원", "int"], ["vat", "부가세(별도면 10%를 더해요)", ["확인 전", "포함", "별도"]], ["extras", "추가 비용 항목(할인은 -로 적어요)", "extras"], ["deposit", "계약금", "won"], ["paid", "지금까지 낸 금액", "won"],
    ["#", "주차"], ["parking", "주차 대수와 위치", "text"], ["parkingFee", "무료 시간과 초과 요금", "text"],
    ["#", "위치와 예식"], ["address", "주소", "text"], ["station", "가까운 역", "text"], ["interval", "예식 간격", "text"], ["slots", "예식 시간", "text"], ["openDates", "남은 날짜와 시간", "area"],
    ["#", "우리 평가"], ["groomScore", `${people()[1]} 점수`, ["", "1", "2", "3", "4", "5"]], ["brideScore", `${people()[2]} 점수`, ["", "1", "2", "3", "4", "5"]], ["memo", "메모", "area"], ["photo", "사진", "photo"]] },
  sdm: { title: "스드메 업체", fields: () => [["name", "업체 이름", "text", 1], ["kind", "종류", KINDS], ["status", "진행 상태", SDM_STATUS],
    ["#", "일정"], ["consultAt", "상담 예정일과 시간", "datetime-local"], ["workAt", "촬영이나 피팅하는 날", "datetime-local"],
    ["#", "비용"], ["plan", "견적 금액", "won"], ["paid", "지금까지 낸 금액", "won"], ["more", "추가 비용 메모(피팅비, 헬퍼비, 원본비 등)", "area"],
    ["#", "업체 정보"], ["phone", "전화번호", "tel"], ["place", "위치", "text"], ["link", "홈페이지나 인스타그램 주소", "url"], ["memo", "메모", "area"], ["photo", "사진", "photo"]] },
  event: { title: "일정", fields: () => [["title", "일정 이름", "text", 1], ["at", "날짜와 시간", "datetime-local", 1], ["cat", "분류", cats("event"), 0, "event"], ["venueId", "관련 식장", venueOpts()], ["place", "장소", "text"], ["memo", "메모", "area"]] },
  todo: { title: "할 일", fields: () => [["title", "할 일", "text", 1], ["due", "언제까지", "date"], ["urgent", "중요도", ["보통", "급함"]], ["who", "담당", WHO.map(w => [w, whoName(w)])], ["cat", "분류", cats("todo"), 0, "todo"], ["venueId", "관련 식장", venueOpts()], ["memo", "메모", "area"]] },
  cost: { title: "비용", fields: () => [["title", "항목 이름", "text", 1], ["cat", "분류", cats("cost"), 0, "cost"], ["plan", "예상 금액", "won"], ["paid", "지금까지 낸 금액", "won"], ["due", "잔금 치르는 날", "date"], ["memo", "업체와 메모", "area"]] },
  guest: { title: "하객", fields: () => [["name", "이름", "text", 1], ["side", "어느 쪽 하객", SIDES], ["group", "그룹", cats("guest"), 0, "guest"], ["count", "오는 인원(본인 포함)", "int"], ["rsvp", "참석 여부", RSVP], ["invite", "청첩장", ["아직", "전달함"]], ["memo", "메모", "area"]] },
  settings: { title: "기본 정보", fields: () => [["weddingOn", "예식일", "date"], ["budget", "전체 예산", "won"], ["groom", "신랑 이름 또는 별명", "text"], ["bride", "신부 이름 또는 별명", "text"]] }
};
const optHtml = (o, v) => o.map(x => { const [k, l] = Array.isArray(x) ? x : [x, x || "아직 없음"]; return `<option value="${esc(k)}"${String(v ?? "") === String(k) ? " selected" : ""}>${esc(l)}</option>`; }).join("");
const wonIn = (v, a) => `<input ${a} inputmode="numeric" autocomplete="off" data-won value="${has(v) ? (+v).toLocaleString("ko-KR") : ""}" placeholder="원 단위로 입력">`;
const xRow = (x = {}) => `<div class="xrow" data-s="${esc(x.s)}" data-a="${esc(x.amount)}"><input data-x="name" aria-label="항목 이름" placeholder="예: 폐백실" value="${esc(x.name)}">${wonIn(x.amount, 'data-x="amount" aria-label="금액"')}<select data-x="per" aria-label="계산 방식">${optHtml(["한 번", "1인당"], x.per)}</select><button type="button" class="btn" data-do="x-del">빼기</button></div>`;
function openForm(type, id, preset, focusKey) {
  const F = FORMS[type], cur = { ...preset, ...(items[id] || {}) }; let photo = pic(cur); const isNew = !items[id] && type !== "settings";
  const html = F.fields().map(([k, label, t, req, group]) => {
    if (k === "#") return `<div class="grp">${label}</div>`;
    const v = cur[k], a = `id="f-${k}" name="${k}"${req ? " required" : ""}`;
    if (t === "extras") return `<div class="fld"><span>${label}</span><div id="xs">${(v || []).map(xRow).join("")}</div><button type="button" class="btn" data-do="x-add">항목 추가</button></div>`;
    if (t === "photo") return `<div class="fld"><span>${label}</span><div class="phf"><img class="ph" id="ph" alt="고른 사진" src="${photo}"${photo ? "" : " hidden"}><label class="btn file">${ic("pic")}사진 고르기<input id="f-photo" type="file" accept="image/*"></label><button type="button" class="btn" id="ph-del"${photo ? "" : " hidden"}>빼기</button></div></div>`;
    let f;
    if (Array.isArray(t)) { const o = has(v) && !t.some(x => (Array.isArray(x) ? x[0] : x) === v) ? [...t, v] : t; f = `<select ${a}${group ? ` data-group="${group}"` : ""}>${optHtml(o, v)}${group ? '<option value="+">새 ${group === "guest" ? "그룹" : "분류"} 추가</option>' : ""}</select>`; }
    if (Array.isArray(t) && t.length <= 3 && !group && k !== "venueId") { const o = t.map(x => Array.isArray(x) ? x : [x, x]), c = o.some(x => x[0] === v) ? v : o[0][0]; if (!has(v) || c === v) return `<fieldset><legend>${esc(label)}</legend><div class="seg">${o.map(([x, l]) => `<label><input type="radio" name="${k}" value="${esc(x)}"${x === c ? " checked" : ""}><span>${esc(l)}</span></label>`).join("")}</div></fieldset>`; }
    if (f) ; else if (t === "area") f = `<textarea ${a}>${esc(v)}</textarea>`;
    else if (t === "won") f = wonIn(v, a);
    else if (t === "int") f = `<input ${a} inputmode="numeric" data-won value="${esc(v)}">`;
    else f = `<input ${a} type="${t}" value="${esc(v)}" autocomplete="off">`;
    return `<label>${esc(label)}${f}</label>${group ? `<label hidden>새 ${group === "guest" ? "그룹" : "분류"} 이름<input id="f-${k}-new" maxlength="20"></label>` : ""}`;
  }).join("");
  const d = $("#dlg");
  d.innerHTML = `<form novalidate><span class="grab"></span><h2 id="dlg-title">${F.title} ${isNew ? "추가" : "고치기"}</h2>${html}<p class="err" role="alert"></p><div class="act"><button type="button" class="btn" data-do="close">취소</button>${isNew || type === "settings" ? "" : '<button type="button" class="btn bad" data-do="form-del">삭제</button>'}<button class="btn main">저장</button></div></form>`;
  const form = d.querySelector("form"), err = d.querySelector(".err");
  const showPhoto = () => { $("#ph").hidden = $("#ph-del").hidden = !photo; if (photo) $("#ph").src = photo; };
  if ($("#f-photo")) {
    $("#f-photo").onchange = async e => { const file = e.target.files[0], save = form.querySelector(".act .main"); if (!file) return; save.disabled = true; err.textContent = ""; try { photo = await shrink(file); } catch { err.textContent = "이 사진은 열 수 없어요. 다른 사진을 골라 주세요."; } save.disabled = false; e.target.value = ""; if (form.isConnected) showPhoto(); };
    $("#ph-del").onclick = () => { photo = ""; showPhoto(); };
  }
  form.onsubmit = e => {
    e.preventDefault(); const out = {};
    for (const [k, label, t, req, group] of F.fields()) {
      if (k === "#") continue;
      if (t === "extras") { out[k] = [...form.querySelectorAll(".xrow")].map(r => { const g = n => r.querySelector(`[data-x=${n}]`).value.trim(); const amount = (g("amount").startsWith("-") ? -1 : 1) * g("amount").replace(/\D/g, "") || 0; return { name: g("name") || "추가 비용", amount, per: g("per"), ...(r.dataset.s && +r.dataset.a === amount ? { s: r.dataset.s } : {}) }; }).filter(x => x.amount || x.name !== "추가 비용"); continue; }
      if (t === "photo") { out[k] = photo; continue; }
      const el = form.elements[k]; let v = el.value.trim();
      if (group && v === "+") { v = $(`#f-${k}-new`).value.trim(); if (!v) { err.textContent = "새 이름을 적어 주세요."; return; } if (group !== "guest" && !cats(group).includes(v)) addCat(group, v); }
      if (req && !v) { err.textContent = `${label} 칸을 채워 주세요.`; el.focus(); return; }
      if (t === "won" || t === "int") v = v === "" ? "" : +v.replace(/\D/g, "");
      if (t === "url" && v && !/^https?:\/\//i.test(v)) v = "https://" + v;
      // 바뀐 칸만 저장해야 두 사람이 다른 칸을 동시에 고쳐도 서로 덮어쓰지 않는다.
      out[k] = v;
    }
    const patch = {}; for (const k in out) if (JSON.stringify(out[k]) !== JSON.stringify(cur[k] ?? (Array.isArray(out[k]) ? [] : "")) || (isNew && has(out[k]))) patch[k] = out[k];
    if (type === "venue" && has(patch.consultAt) && ["접수 전", "접수함"].includes(out.status)) patch.status = "상담 예정";
    d.close();
    if (isNew || Object.keys(patch).length) { put(type === "settings" ? "settings" : id || newId(type), { ...patch, type, ...(isNew ? { createdAt: Date.now() } : {}) }); toast("저장했어요."); }
  };
  d.dataset.id = id || ""; d.showModal(); d.scrollTop = 0;
  if (focusKey) { const x = form.elements[focusKey], n = x?.length && !x.tagName ? x[0] : x; if (n) { n.focus({ preventScroll: true }); (n.closest("fieldset,label") || n).scrollIntoView({ block: "center" }); } }
}
const sdmPreset = () => ({ kind: location.hash === "#sdm" && ui.sdm !== "전체" ? ui.sdm : KINDS[0] });
const guestPreset = () => { const side = location.hash === "#guests" && ui.side !== "전체" ? ui.side : SIDES[0]; return { side, group: sideGroups(side)[0] || "기타", count: 1 }; };
const sideSeg = v => `<fieldset><legend>어느 쪽 하객</legend><div class="seg">${SIDES.map(s => `<label><input type="radio" name="side" value="${s}"${s === v ? " checked" : ""}><span>${s}</span></label>`).join("")}</div></fieldset>`;
const sheet = (id, title, body, foot) => { const d = $("#dlg"); d.innerHTML = `<form id="${id}" novalidate><span class="grab"></span><h2 id="dlg-title">${title}</h2>${body}<p class="err" role="alert"></p><div class="act"><button type="button" class="btn" data-do="close">취소</button>${foot}</div></form>`; d.showModal(); d.scrollTop = 0; };
function openGroup(side, g) {
  const n = g ? guestsOf(side).filter(x => gName(x) === g).length : 0;
  sheet("grpform", g ? "그룹 고치기" : "그룹 추가", `<label>그룹 이름<input name="g" maxlength="20" autocomplete="off" placeholder="예: 대학교 친구" value="${esc(g)}"></label>${sideSeg(side)}${n ? `<p class="sub">이 그룹의 이름 ${n}개도 함께 바뀌어요.</p>` : ""}`, `${g ? '<button type="button" class="btn bad" data-do="grp-del">삭제</button>' : ""}<button class="btn main">저장</button>`);
  Object.assign($("#grpform").dataset, { side, g });
}
/* 그룹을 옮기거나 지울 때, 기본 그룹은 숨김 목록에 넣고 직접 만든 그룹은 기록을 지운다. */
const dropGroup = (side, g) => [...list("cat").filter(c => c.group === "guest-" + side && c.name === g).map(c => [c.id, null]), ...(GGROUPS.includes(g) ? [["settings", { type: "settings", guestHide: [...new Set([...(settings().guestHide || []), side + ":" + g])] }]] : [])];
const makeGroup = (side, g) => GGROUPS.includes(g) ? [["settings", { type: "settings", guestHide: (settings().guestHide || []).filter(x => x !== side + ":" + g) }]] : [[newId("cat"), { type: "cat", group: "guest-" + side, name: g, createdAt: Date.now() }]];
function openPaste() {
  sheet("pasteform", "시트에서 붙여넣기", `<p class="sub">구글 시트나 엑셀에서 그룹 이름이 있는 줄부터 끝까지 복사해 붙여 넣어 주세요. 첫 줄은 그룹 이름, 그 아래는 사람 이름으로 읽어요.</p>${sideSeg(ui.side === "전체" ? SIDES[0] : ui.side)}<label>복사한 내용<textarea name="t" rows="6" placeholder="여기에 붙여 넣기"></textarea></label><div id="pv" class="sub" role="status"></div>`, '<button class="btn main" disabled>넣기</button>');
}
function previewPaste() { const f = $("#pasteform"), x = readSheet(f.elements.t.value, f.elements.side.value), n = x.rows.length; f.querySelector(".main").disabled = !n; f.querySelector(".main").textContent = n ? `${n}개 넣기` : "넣기"; $("#pv").innerHTML = !f.elements.t.value.trim() ? "" : `${n ? `<b>그룹 ${x.groups.length}개, 이름 ${n}개를 찾았어요.</b><br>${x.groups.map(g => `${esc(g)} ${x.rows.filter(y => y.group === g).length}개`).join(", ")}` : "새로 넣을 이름이 없어요. 첫 줄에 그룹 이름이 있는지 확인해 주세요."}${x.dup ? `<br>이미 있거나 겹치는 이름 ${x.dup}개는 빼요.` : ""}${x.lost ? `<br><span class="bad">그룹 이름이 없는 칸 ${x.lost}개는 넣지 못해요.</span>` : ""}`; }
const addCat = (group, name) => put(newId("cat"), { type: "cat", group, name, createdAt: Date.now() });
function openPicker() {
  $("#dlg").innerHTML = `<div class="pick"><span class="grab"></span><h2 id="dlg-title">무엇을 추가할까요</h2><div class="pg">${["venue", "sdm", "guest", "event", "todo", "cost"].map(t => `<button type="button" data-do="new" data-type="${t}"><span class="ci">${ic(TYPEICON[t])}</span>${FORMS[t].title}</button>`).join("")}</div><button type="button" class="btn soft" data-do="close">닫기</button></div>`;
  $("#dlg").showModal();
}

/* ---------- 아이콘 ---------- */
const I = {
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  hall: '<path d="M3 20.500h18M4.500 20v-8.500a7.500 7.500 0 0 1 15 0V20M9 20v-7a3 3 0 0 1 6 0v7"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M15.5 15h2"/>',
  check: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-4.9"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2.500"/><path d="M8.500 7.500h7M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>',
  undo: '<path d="M8 5 4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11H9"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  people: '<circle cx="9" cy="8.500" r="3.500"/><path d="M3 19.500c0-4 2.500-6 6-6s6 2 6 6M15.500 5.300a3.500 3.500 0 0 1 0 6.400M17.500 14c2.200.7 3.500 2.600 3.500 5.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>', next: '<path d="m9.5 5 7 7-7 7"/>',
  phone: '<path d="M6 4h3l1.5 4.5L8.3 10a11 11 0 0 0 5.7 5.7l1.5-2.2L20 15v3a2 2 0 0 1-2.2 2A15.500 15.500 0 0 1 4 6.200 2 2 0 0 1 6 4z"/>',
  pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>',
  globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"/>',
  pen: '<path d="m4 20 1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  dress: '<path d="M9 3v4l3 2 3-2V3M9 7l1 5-5 8c4 1.500 10 1.500 14 0l-5-8 1-5"/>',
  suit: '<path d="m9 4-5 3v13h16V7l-5-3M9 4l3 6 3-6M12 10v10M9 4h6"/>',
  ring: '<circle cx="12" cy="15" r="5.500"/><path d="m9 6 1.500-2.500h3L15 6l-3 3.500z"/>',
  plane: '<path d="m3 13 18-9-6 17-3.500-6.500zM11.500 14.500 21 4"/>',
  sofa: '<path d="M6 11V8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3M4 11a2 2 0 0 1 2 2v1h12v-1a2 2 0 1 1 3 1.700V18H3v-3.300A2 2 0 0 1 4 11zM5 18v2M19 18v2"/>',
  mail: '<rect x="3" y="6" width="18" height="13" rx="2.500"/><path d="m4 8 8 6 8-6"/>',
  pic: '<rect x="3" y="5" width="18" height="14" rx="2.500"/><circle cx="8.500" cy="10" r="1.500"/><path d="m4 17 5-4 3 2.500 4-4.500 5 5"/>',
  tag: '<path d="M4 5v6l9 9 7-7-9-9H5a1 1 0 0 0-1 1z"/><circle cx="8.500" cy="8.500" r="1.200"/>'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${I[n] || I.tag}</svg>`;
const CATICON = { "식장": "hall", "스드메": "dress", "예복과 한복": "suit", "예물과 예단": "ring", "신혼여행": "plane", "신혼집과 혼수": "sofa", "청첩장": "mail" };
const TONES = ["#1a76cc", "#7fd0a3", "#a797ee", "#6cb8fb", "#f2c14e", "#2459a0", "#14784a", "#8a9bb0"];
const ART = {
  dress: '<path fill="#bfe0ff" d="M70 52c-6 24-22 42-38 60 30 12 74 12 104 0-16-18-32-36-38-60z"/><path fill="#6cb8fb" d="M66 24c6 8 12 10 18 4 6 6 12 4 18-4l2 14-6 14H70l-6-14z"/><path fill="#f2c14e" d="M70 50h28v6H70z"/><path d="M66 24V10M102 24V10M84 62v54M68 74c-4 16-10 28-16 38M100 74c4 16 10 28 16 38"/><circle fill="#7fd0a3" cx="84" cy="53" r="5"/>',
  rent: '<path d="M18 118h132" /><path fill="#bfe0ff" d="M34 118V62l50-34 50 34v56z"/><path fill="#6cb8fb" d="M26 66 84 26l58 40-6 9-52-36-52 36z"/><path fill="#fff" d="M68 118V92a16 16 0 0 1 32 0v26z"/><path d="M84 77v41"/><circle fill="#7fd0a3" cx="84" cy="56" r="8"/><path fill="#fff" d="M44 84h14v16H44zM110 84h14v16h-14z"/><path d="M84 26V10"/><path fill="#7fd0a3" d="M84 10h18l-5 5 5 5H84z"/>',
  deco: '<path fill="#6cb8fb" d="m62 78 22 46 22-46z"/><path d="m72 80 12 38 12-38"/><path fill="#7fd0a3" d="M44 70c-8-8-6-18-6-18s12 0 16 10zM124 70c8-8 6-18 6-18s-12 0-16 10z"/><circle fill="#cfc6f7" cx="60" cy="56" r="17"/><circle fill="#cfc6f7" cx="108" cy="56" r="17"/><circle fill="#fff" cx="84" cy="40" r="19"/><circle fill="#bfe0ff" cx="84" cy="68" r="16"/><circle fill="#f2c14e" cx="84" cy="40" r="6"/><circle fill="#fff" cx="60" cy="56" r="5"/><circle fill="#fff" cx="108" cy="56" r="5"/><circle fill="#fff" cx="84" cy="68" r="5"/><path fill="#7fd0a3" d="M70 96h28l6 8-20-3-20 3z"/>',
  meal: '<ellipse fill="#bfe0ff" cx="84" cy="100" rx="58" ry="14"/><path fill="#6cb8fb" d="M36 94a48 48 0 0 1 96 0z"/><path fill="#fff" d="M30 94h108v7H30z"/><circle fill="#7fd0a3" cx="84" cy="40" r="7"/><path stroke="#fff" d="M50 82a36 36 0 0 1 20-22"/><path d="M62 28c-4-5 4-8 0-14M84 24c-4-5 4-8 0-14M106 28c-4-5 4-8 0-14"/>',
  drink: '<g transform="rotate(-10 60 70)"><path fill="#fff" d="M46 24h28l-3 42a11 11 0 0 1-22 0z"/><path fill="#7fd0a3" d="M47.500 44h25l-1.500 22a11 11 0 0 1-22 0z"/><path d="M60 77v34M48 112h24"/></g><g transform="rotate(10 108 70)"><path fill="#fff" d="M94 24h28l-3 42a11 11 0 0 1-22 0z"/><path fill="#6cb8fb" d="M95.500 44h25l-1.500 22a11 11 0 0 1-22 0z"/><path d="M108 77v34M96 112h24"/></g><path d="M84 6v10M70 9l4 8M98 9l-4 8"/>',
  guests: '<path fill="#bfe0ff" d="M14 116c0-22 10-32 26-32s26 10 26 32zM102 116c0-22 10-32 26-32s26 10 26 32z"/><circle fill="#fff" cx="40" cy="66" r="15"/><circle fill="#fff" cx="128" cy="66" r="15"/><path fill="#6cb8fb" d="M50 118c0-28 12-40 34-40s34 12 34 40z"/><circle fill="#fff" cx="84" cy="52" r="20"/><path fill="#2459a0" d="M64 50c0-16 9-22 20-22s20 6 20 22c-8-2-12-6-14-10-6 6-16 10-26 10z"/><path fill="#7fd0a3" d="m84 84-10-5v12zM84 84l10-5v12z"/><path d="M78 60c4 4 8 4 12 0"/>',
  extra: '<path fill="#fff" d="M46 14h76v104l-9.500-7-9.500 7-9.500-7-9.500 7-9.500-7-9.500 7-9.500-7-9.500 7z"/><path fill="#bfe0ff" d="M46 14h76v22H46z"/><path d="M60 52h28M60 68h28M60 84h20M102 52h6M102 68h6"/><circle fill="#7fd0a3" cx="116" cy="92" r="19"/><path stroke="#fff" stroke-width="4" d="M116 83v18M107 92h18"/>',
  done: '<path fill="#6cb8fb" d="M34 118V88h100v30z"/><path fill="#bfe0ff" d="M48 88V62h72v26z"/><path fill="#6cb8fb" d="M62 62V42h44v20z"/><path fill="#fff" d="M34 88h100v7c0 8-12 8-12 0 0 8-13 8-13 0 0 8-12 8-12 0 0 8-13 8-13 0 0 8-13 8-13 0 0 8-12 8-12 0 0 8-13 8-13 0 0 8-12 8-12 0zM48 62h72v5c0 7-12 7-12 0 0 7-12 7-12 0 0 7-12 7-12 0 0 7-12 7-12 0 0 7-12 7-12 0 0 7-12 7-12 0z"/><path d="M22 118h124"/><path fill="#7fd0a3" d="M84 40c-13-9-15-14-15-19a7.500 7.500 0 0 1 15-3 7.500 7.500 0 0 1 15 3c0 5-2 10-15 19z"/>',
  call: '<rect fill="#6cb8fb" x="54" y="14" width="60" height="106" rx="10"/><path fill="#fff" d="M61 28h46v70H61z"/><path d="M78 109h12"/><path fill="#7fd0a3" d="M66 40h36v24H84l-8 8v-8H66z"/><path stroke="#fff" d="M74 52h20"/><path d="M38 44c-8 12-8 30 0 42M130 44c8 12 8 30 0 42"/>'
};
const art = k => `<svg class="art" viewBox="0 0 168 128" fill="none" stroke="#2459a0" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ART[k]}</svg>`;

/* ---------- 비용 계산 ---------- */
const STEPS = [
  { k: "rent", t: "대관료", q: "대관료는 얼마인가요?", step: 500000, max: 60000000, big: 10, hint: "예식장을 빌리는 값이에요." },
  { k: "guarantee", art: "guests", t: "보증인원", q: "보증인원은 몇 명인가요?", step: 10, max: 800, big: 5, unit: "명", hint: "식대와 음료값에 곱해지는 인원이에요." },
  { k: "meal", t: "식대", q: "식대는 1인당 얼마인가요?", step: 1000, max: 300000, big: 10 },
  { k: "drink", t: "음료와 주류", q: "음료는 1인당 얼마인가요?", step: 200, max: 60000, big: 10, zero: "식대에 포함이에요" },
  { k: "deco", t: "연출과 꽃장식", q: "연출과 꽃장식은 얼마인가요?", step: 100000, max: 30000000, big: 10, zero: "대관료에 포함이에요" },
  { k: "extra", t: "기타", q: "더 드는 비용이 있나요?" },
  { k: "done", t: "계산 결과", q: "이만큼 들어요" }];
const fmt = (s, n) => s.unit ? n.toLocaleString("ko-KR") + s.unit : won(n), HINT = "숫자를 눌러 식을 바로 적어도 돼요.";
/* 고치는 동안은 draft에 모았다가 손을 멈추면 한 번에 저장한다. */
let draft = { id: "", p: {} }, saveT, drag = null;
const live1 = v => draft.id === v.id ? { ...v, ...draft.p } : v;
const inPlay = () => list("venue").filter(v => v.status !== "제외").map(live1);
function cur() { const vs = inPlay(), v = vs.find(x => x.id === ui.cv) || vs[0]; if (v) ui.cv = v.id; return v; }
/* 상담 답은 적는 동안 모았다가 손을 멈추거나 칸을 나가면 저장한다. */
let ansT, ans = null, hold = 0;
function saveAns() { clearTimeout(ansT); if (!ans) return; const { id, k, v } = ans; ans = null; const x = items[id]; if (!x || (x["q_" + k] || "") === v) return; put(id, { ["q_" + k]: v, ...(v ? { ["k_" + k]: true } : {}) }); }
const grow = t => { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; };
function flush() { saveAns(); clearTimeout(saveT); const { id, p } = draft; if (!id) return; draft = { id: "", p: {} }; if (items[id]) { items[id] = { ...items[id], ...p }; put(id, p); } }
function edit(p) {
  const v = cur(); if (!v) return; if (draft.id && draft.id !== v.id) flush();
  if (!("quote" in p) && (!v.quote || v.quote === "인터넷 참고가")) p.quote = "직접 계산";
  draft = { id: v.id, p: { ...draft.p, ...p } }; clearTimeout(saveT); saveT = setTimeout(flush, 700);
}
const setExtra = (i, p) => edit({ extras: (cur().extras || []).map((x, j) => j === i ? { ...x, ...p } : x) });
const stack = (q, scale = 1) => `<div class="bar" aria-hidden="true" style="width:${scale * 100}%">${q.pos.map(l => `<i style="flex:${l.a};background:${COL[l.k]}"></i>`).join("")}</div>`;
const legend = q => `<div class="leg">${q.pos.map(l => `<span><i class="dot" style="background:${COL[l.k]}"></i>${esc(l.n)} ${l.p}%</span>`).join("")}</div>`;
function compare() { const vs = inPlay(), Q = vs.map(quote), mx = Math.max(1, ...Q.map(q => q.total)); return `<div class="cmp">${vs.map((v, i) => `<a href="#${esc(v.id)}"><span class="head"><span>${esc(v.name)}</span><b class="num">${Q[i].total ? won(Q[i].total) : "미확인"}</b></span>${stack(Q[i], Math.max(0, Q[i].total) / mx)}</a>`).join("")}</div>`; }
function receipt(v) {
  const q = quote(v);
  return `<div class="head"><h2>${esc(v.name)}</h2><span class="sub">누르면 고칠 수 있어요</span></div>${stack(q)}${legend(q)}<div class="eqs">${q.L.map(l => `<button class="eq" data-do="calc" data-id="${esc(v.id)}" data-n="${STEPS.findIndex(s => s.k === (l.k === "vat" ? "extra" : l.k))}"><i class="dot" style="background:${COL[l.k]}"></i><b>${esc(l.n)}</b><span class="num">${l.a === null ? '<span class="mute">미확인</span>' : won(l.a)}</span>${l.f ? `<span class="f">${esc(l.f)}</span>` : ""}</button>`).join("")}</div><div class="tot"><b>합계</b><span class="total">${won(q.total)}</span></div>${q.miss.length ? `<p class="sub">아직 모르는 항목: ${q.miss.join(", ")}. 합계에서 빠져 있어요.</p>` : ""}`;
}
const stepKeys = s => s.step ? [s.k, "quote"] : s.k === "extra" ? ["extras", "vat", "quote"] : [];
const pickKeys = (v, s) => Object.fromEntries(stepKeys(s).map(k => [k, v[k] ?? (k === "extras" ? [] : "")]));
let calcKey = "";
const shape = () => JSON.stringify([cur(), ui.cs].map(x => x?.id ? [x.id, x.vat, x.extras] : x).concat(inPlay().map(v => [v.id, v.name])));
function live() {
  const s = STEPS[ui.cs], v = cur(), q = quote(v), n = $("#num"); calcKey = shape();
  if ($("#rc")) $("#rc").innerHTML = receipt(v);
  $("#sofar").textContent = "지금까지 " + won(q.total);
  $("#undo").hidden = JSON.stringify(pickKeys(v, s)) === JSON.stringify(ui.base.p);
  if (n) { if (document.activeElement !== n) n.value = has(v[s.k]) ? fmt(s, +v[s.k]) : ""; ruler(); const z = $("#zero"); if (z) z.setAttribute("aria-checked", v[s.k] === 0); }
  if (s.k === "extra") { $("#exsum").textContent = won(q.L.filter(l => l.k === "extra").reduce((a, l) => a + l.a, 0)); (v.extras || []).forEach((x, i) => { const e = $(`[data-r="${i}"]`); if (!e) return; const bad = x.s && calc(x.s) === null; e.className = "hint" + (bad ? " bad" : ""); e.textContent = bad ? "식을 다시 확인해 주세요" : x.amount && isExpr(x.s || "") ? "= " + won(x.amount) : ""; }); }
}
function ruler() {
  const s = STEPS[ui.cs], r = $("#ruler"); if (!r) return; const val = +cur()[s.k] || 0, w = r.clientWidth, px = 13, c = val / s.step, k = Math.ceil(w / 2 / px) + 6; let h = "";
  for (let n = Math.max(0, Math.floor(c - k)); n <= Math.min(Math.max(s.max, val) / s.step, c + k); n++) { const x = w / 2 + (n - c) * px, L = n % s.big === 0; h += `<i class="${L ? "L" : ""}" style="left:${x}px"></i>`; if (L) h += `<span style="left:${x}px">${n ? fmt(s, n * s.step) : "0"}</span>`; }
  r.innerHTML = h; r.setAttribute("aria-valuenow", val); r.setAttribute("aria-valuetext", fmt(s, val));
}
function setVal(n) { const s = STEPS[ui.cs], v = cur(), h = $("#hint"); edit({ [s.k]: Math.max(0, Math.min(Math.max(s.max, +v[s.k] || 0), Math.round(n / s.step) * s.step)) }); h.className = "hint"; h.textContent = s.hint || HINT; live(); }


/* ---------- 화면 ---------- */
const ui = { cv: "", cs: 0, base: null, venues: "list", vtab: "talk", todo: "전체", sdm: "전체", side: "전체", ask: "전체", askLeft: "all", month: today().slice(0, 7), day: "" };
const TABS = [["home", "홈", "home"], ["venues", "식장", "hall"], ["sdm", "스드메", "dress"], ["guests", "하객", "people"], ["schedule", "일정", "cal"], ["calc", "비용", "calc"], ["todo", "할 일", "check"]];
const TYPEICON = { venue: "hall", sdm: "dress", guest: "people", event: "cal", todo: "check", cost: "wallet" };
const empty = (msg, type, label, cat) => `<div class="empty"><p>${msg}</p><button class="btn soft" data-do="new" data-type="${type}"${cat ? ` data-cat="${esc(cat)}"` : ""}>${label}</button></div>`;
const card = (title, body, more = "") => `<section class="card">${title ? `<div class="head"><h2>${title}</h2>${more}</div>` : ""}${body}</section>`;
const seg = (key, opts, label) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([k, l]) => `<button id="seg-${k}" aria-pressed="${ui[key] === k}" data-do="ui" data-key="${key}" data-val="${k}">${l}</button>`).join("")}</div>`;
const pill = s => `<span class="pill p${STATUS.indexOf(s)}">${esc(s || "접수 전")}</span>`;
const dueKey = t => t.due || (t.urgent === "급함" ? "0" : "9999");
const todoSort = (a, b) => (b.urgent === "급함") - (a.urgent === "급함") || dueKey(a).localeCompare(dueKey(b)) || (a.createdAt || 0) - (b.createdAt || 0);
const todoRow = t => { const v = items[t.venueId], late = !t.done && t.due && dayDiff(t.due) < 0;
  return `<li class="row ${t.done ? "done" : ""}"><button class="check" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(t.title)} 완료" data-do="toggle" data-id="${esc(t.id)}"></button><button class="grow" data-do="edit" data-type="todo" data-id="${esc(t.id)}"><b>${esc(t.title)}</b><span class="sub ${late ? "bad" : !t.done && t.urgent === "급함" ? "hot" : ""}">${esc([t.due ? `${when(t.due)}까지, ${dday(t.due)}` : t.urgent === "급함" ? "지금 바로" : "기한 없음", whoName(t.who)].filter(Boolean).join(", "))}</span></button>${!t.done && v ? `<a class="icb" href="#${esc(v.id)}" aria-label="${esc(v.name)} 보기">${ic("hall")}</a>` : ""}</li>`; };
const allEvents = () => [
  ...list("event").map(e => ({ at: e.at, title: e.title, sub: [e.cat, e.place || items[e.venueId]?.name].filter(Boolean).join(", "), type: "event", id: e.id })),
  ...list("venue").filter(v => v.status !== "제외").flatMap(v => [v.consultAt && { at: v.consultAt, title: v.name + " 상담", sub: v.address || "", type: "venue", id: v.id }, v.applyOn && v.status === "접수 전" && { at: v.applyOn, title: v.name + " 상담 접수", sub: v.phone || "", type: "venue", id: v.id }]),
  ...list("sdm").filter(x => x.status !== "제외").flatMap(x => [x.consultAt && { at: x.consultAt, title: x.name + " 상담", sub: x.place || x.kind, type: "sdm", id: x.id }, x.workAt && { at: x.workAt, title: `${x.name} ${WORK[x.kind] || "일정"}`, sub: x.place || x.kind, type: "sdm", id: x.id }]),
  ...list("cost").filter(c => c.due).map(c => ({ at: c.due, title: c.title + " 잔금", sub: has(c.plan) ? won(Math.max(0, c.plan - (c.paid || 0))) : "", type: "cost", id: c.id })),
  settings().weddingOn && { at: settings().weddingOn, title: "예식일", sub: "", type: "settings", id: "settings" }].filter(x => x && x.at).sort((a, b) => a.at.localeCompare(b.at));
const opener = (e, cls, inner) => e.type === "venue" ? `<a class="${cls}" href="#${esc(e.id)}">${inner}</a>` : `<button class="${cls}" data-do="edit" data-type="${e.type}" data-id="${esc(e.id)}">${inner}</button>`;
const eventRow = e => `<li>${opener(e, "row", `<span class="date"><b>${+e.at.slice(8, 10)}</b>${+e.at.slice(5, 7)}월</span><span class="grow"><b>${esc(e.title)}</b><span class="sub">${esc([when(e.at), e.sub].filter(Boolean).join(", "))}</span></span><span class="dd">${dday(e.at)}</span>`)}</li>`;
const costRow = c => `<li>${opener(c, "row", `<span class="grow"><b>${esc(c.title)}</b><span class="sub">${esc(["낸 금액 " + won(c.paid), c.due && when(c.due) + " 잔금"].filter(Boolean).join(", "))}</span></span><span class="num">${has(c.plan) ? won(c.plan) : "미정"}</span>`)}</li>`;
const rowsOf = (a, f) => `<ul class="rows">${a.map(f).join("")}</ul>`;
const tel = p => "tel:" + esc(p.replace(/[^\d+]/g, ""));
const sum = (r, k) => r.reduce((n, c) => n + (+c[k] || 0), 0);
const sdmRows = () => list("sdm").filter(x => x.status === "계약").map(x => ({ id: x.id, type: "sdm", title: x.name, cat: "스드메", plan: x.plan, paid: x.paid }));
const face = (x, k) => pic(x) ? `<img class="ph" src="${pic(x)}" alt="${esc(x.name)} 사진">` : art(k);
function budgetRows() {
  const vs = list("venue").filter(v => v.status !== "제외"), base = vs.find(v => v.status === "계약") || vs.find(v => v.id === settings().baseVenue);
  return [...(base ? [{ id: base.id, type: "venue", title: base.name, cat: "식장", plan: quote(base).total, paid: base.paid }] : []), ...sdmRows(), ...list("cost")];
}
const venueCard = v => { const q = quote(v); return `<li class="card fl vcard"><a class="pad" href="#${esc(v.id)}"><span class="vtop">${face(v, "rent")}<span class="grow">${pill(v.status)}<b class="vname">${esc(v.name)}</b><span class="sub">${esc(v.station || "")}</span></span></span><span class="total">${q.total ? won(q.total) : "미확인"}</span><span class="sub">${esc(v.quote || "예상 비용")}${+v.guarantee ? `, ${v.guarantee}명 기준` : ""}</span>${stack(q)}${legend(q)}<span class="sub vd">${v.consultAt ? "상담 " + when(v.consultAt) : v.applyOn && v.status === "접수 전" ? when(v.applyOn) + " 상담 접수" : "상담 날짜 미정"}</span></a><div class="duo">${v.phone ? `<a class="flush alt" href="${tel(v.phone)}">${ic("phone")}전화</a>` : ""}${v.status === "제외" ? "" : `<button class="flush" data-do="calc" data-id="${esc(v.id)}" data-n="0">비용 계산하기</button>`}</div></li>`; };

const sdmCard = x => { const url = safeUrl(x.link), days = [x.consultAt && "상담 " + when(x.consultAt), x.workAt && `${WORK[x.kind] || "진행"} ${when(x.workAt)}`].filter(Boolean).join(", "); return `<li class="card fl vcard"><button class="pad" data-do="edit" data-type="sdm" data-id="${esc(x.id)}"><span class="vtop">${face(x, "dress")}<span class="grow"><span class="pill p${{ "상담 예정": 2, "계약": 4, "제외": 5 }[x.status] || 0}">${esc(x.status || SDM_STATUS[0])}</span><b class="vname">${esc(x.name)}</b><span class="sub">${esc([x.kind, x.place].filter(Boolean).join(", "))}</span></span></span><span class="total">${has(x.plan) ? won(x.plan) : "미확인"}</span>${x.more ? `<span class="sub pre">${esc(x.more)}</span>` : ""}<span class="sub vd">${days || "날짜 미정"}</span></button>${x.phone || url ? `<div class="duo">${x.phone ? `<a class="flush alt" href="${tel(x.phone)}">${ic("phone")}전화</a>` : ""}${url ? `<a class="flush alt" href="${esc(url)}" target="_blank" rel="noopener">${ic("globe")}홈페이지</a>` : ""}</div>` : ""}</li>`; };

const V = {
  home() {
    const s = settings(), todos = list("todo").filter(t => !t.done).sort(todoSort), ev = allEvents().filter(e => dayDiff(e.at) >= 0), n = ev[0], nv = n && items[n.id], called = list("venue").filter(v => v.status === "접수함" && !v.consultAt);
    const pick = n && (n.type === "venue" ? (nv.consultAt === n.at ? "rent" : "call") : { sdm: "dress", cost: "extra", settings: "done" }[n.type] || "guests");
    return `<button class="card wed" data-do="edit" data-type="settings" data-id="settings"><img src="cover.jpg" alt="옆을 보는 갈색 말"><span class="grow"><b>예식일</b><span class="sub">${s.weddingOn ? when(s.weddingOn) : "눌러서 날짜 정하기"}</span></span><b class="dd">${s.weddingOn ? dday(s.weddingOn) : "미정"}</b></button>
    ${called.map(v => `<section class="card hero"><a class="in" href="#${esc(v.id)}">${face(v, "call")}<b class="ht">${esc(v.name)} 상담 접수</b><span class="total">접수 완료</span><span class="sub">상담 날짜가 잡히면 적어 주세요.</span></a><button class="flush" data-do="edit" data-type="venue" data-id="${esc(v.id)}" data-focus="consultAt">상담 날짜 적기</button></section>`).join("")}
    <section class="card hero">${n ? opener(n, "in", `${face(nv, pick)}<b class="ht">${esc(n.title)}</b><span class="total">${dday(n.at)}</span><span class="sub">${when(n.at)}</span>`) + (n.type === "venue" && nv?.phone ? `<a class="flush" href="${tel(nv.phone)}">${ic("phone")}전화 걸기</a>` : opener(n, "flush", "자세히 보기")) : `<div class="in">${art("done")}<b class="ht">잡힌 일정이 없어요</b><span class="sub">날짜를 넣으면 여기에 가장 먼저 나와요.</span></div><button class="flush" data-do="new" data-type="event">일정 추가</button>`}</section>
    ${card("할 일", todos.length ? rowsOf(todos.slice(0, 4), todoRow) : empty("남은 할 일이 없어요.", "todo", "할 일 추가"), `<a class="lnk" href="#todo">전체 ${todos.length}개</a>`)}
    <section class="card fl">${inPlay().length ? `<div class="pad"><h2>식장 비용 비교</h2>${compare()}</div><a class="flush" href="#calc">비용 계산하기</a>` : `<div class="pad"><h2>식장 비용 비교</h2>${empty("아직 등록한 식장이 없어요.", "venue", "식장 추가")}</div>`}</section>
    <section class="card wide"><h2>준비 항목</h2><ul class="cats">${cats("cost").map(c => { const k = list("todo").filter(t => !t.done && t.cat === c).length; return `<li><a href="#${c === "식장" ? "venues" : c === "스드메" ? "sdm" : "cat/" + encodeURIComponent(c)}"><span class="ci">${ic(CATICON[c])}${k ? `<em aria-label="남은 할 일 ${k}개">${k}</em>` : ""}</span>${esc(c)}</a></li>`; }).join("")}</ul></section>
    ${ev.length > 1 ? card("다가오는 일정", rowsOf(ev.slice(1, 4), eventRow), '<a class="lnk" href="#schedule">달력 보기</a>') : ""}`;
  },
  calc() {
    const v = cur(); if (!v) return card("", empty("식장을 등록하면 비용을 계산할 수 있어요.", "venue", "식장 추가"));
    const s = STEPS[ui.cs], last = s.k === "done", key = v.id + s.k, q = quote(v); if (ui.base?.key !== key) ui.base = { key, p: pickKeys(v, s) }; let m;
    if (s.step) m = `${art(s.art || s.k)}<h2><label for="num">${s.q}</label></h2><input class="bignum" id="num" inputmode="text" autocomplete="off" autocapitalize="off" placeholder="아직 몰라요" aria-describedby="hint"><p class="hint" id="hint" role="status">${s.hint || HINT}</p><div class="ops" role="group" aria-label="수식 넣기">${[["+", "더하기"], ["-", "빼기"], ["×", "곱하기"], ["÷", "나누기"], ["만", "만"]].map(([o, l]) => `<button type="button" data-op="${o}" aria-label="${l}">${o}</button>`).join("")}</div><div class="ruler" id="ruler" role="slider" tabindex="0" aria-label="${s.t}" aria-valuemin="0" aria-valuemax="${s.max}"></div>${s.zero ? `<button class="sw" id="zero" role="switch" aria-checked="${v[s.k] === 0}" data-do="zero">${s.zero}<span class="sws"></span></button>` : ""}`;
    else if (s.k === "extra") m = `${art("extra")}<h2>${s.q}</h2><p class="total" id="exsum"></p><p class="hint">금액 칸에 5만×10 같은 식을 적어도 돼요. 할인은 -50만처럼 적어요.</p>${(v.extras || []).map((x, i) => `<div class="ex"><input data-x="name" data-i="${i}" aria-label="항목 이름" placeholder="예: 폐백실" value="${esc(x.name)}"><input data-x="s" data-i="${i}" autocomplete="off" aria-label="금액이나 식" placeholder="예: 30만" value="${esc(x.s ?? (x.amount ? (+x.amount).toLocaleString("ko-KR") : ""))}"><button class="icb" data-do="xdel" data-i="${i}" aria-label="항목 빼기">${ic("x")}</button><div class="per">${["한 번", "1인당"].map(p => `<button data-do="per" data-i="${i}" data-val="${p}" aria-pressed="${(x.per || "한 번") === p}">${p}</button>`).join("")}<span class="hint" data-r="${i}"></span></div></div>`).join("")}<button class="btn soft full" data-do="xadd">항목 추가</button><div class="fld full"><span>부가세 10%</span><div class="seg" role="group" aria-label="부가세">${["확인 전", "포함", "별도"].map(x => `<button data-do="vat" data-val="${x}" aria-pressed="${(v.vat || "확인 전") === x}">${x}</button>`).join("")}</div></div>`;
    else m = `${art("done")}<h2>${esc(v.name)}</h2><p class="total xl">${won(q.total)}</p>${+v.guarantee && q.total > 0 ? `<p class="sub">하객 1명당 ${won(q.total / v.guarantee)}이 드는 셈이에요.</p>` : ""}<p class="sub">바꾼 금액은 자동으로 저장돼요.</p>${compare()}`;
    return `<div class="chips" role="group" aria-label="식장 고르기">${inPlay().map((x, i) => `<button id="cv-${i}" aria-pressed="${x.id === v.id}" data-do="calc" data-id="${esc(x.id)}" data-n="${ui.cs}">${esc(x.name)}</button>`).join("")}</div>
    <div class="calc"><section class="card askc"><div class="t">${ui.cs ? `<button class="icb" data-do="calc" data-id="${esc(v.id)}" data-n="${ui.cs - 1}" aria-label="이전 질문">${ic("back")}</button>` : "<span></span>"}<span>${s.t}</span><button class="icb" id="undo" data-do="undo" aria-label="처음 값으로 되돌리기" hidden>${ic("undo")}</button></div><div class="m">${m}</div><div class="foot"><div class="head"><span class="sub">${ui.cs + 1} / ${STEPS.length}</span><b id="sofar" aria-live="polite"></b></div><div class="dots">${STEPS.map((x, i) => `<button class="${i < ui.cs ? "on" : ""}" ${i === ui.cs ? 'aria-current="step"' : ""} data-do="calc" data-id="${esc(v.id)}" data-n="${i}" aria-label="${x.t}"></button>`).join("")}</div><button class="flush" id="go" data-do="calc" data-id="${esc(v.id)}" data-n="${last ? 0 : ui.cs + 1}">${last ? "처음부터 고치기" : ui.cs === STEPS.length - 2 ? "결과 보기" : "다음"}</button></div></section>
    <section class="card side${last ? "" : " mid"}" id="rc"></section></div>`;
  },
  venues() {
    const vs = list("venue"), on = vs.filter(v => v.status !== "제외"), off = vs.filter(v => v.status === "제외");
    if (!vs.length) return card("", empty("마음에 드는 식장을 등록하면 비용을 나란히 비교할 수 있어요.", "venue", "식장 추가"));
    const top = seg("venues", [["list", "목록"], ["compare", "비용 비교"]], "식장 보기 방식");
    if (ui.venues === "list") return top + `<ul class="vlist">${on.map(venueCard).join("")}</ul>${off.length ? `<div class="head out"><h2>제외한 식장</h2></div><ul class="vlist dim">${off.map(venueCard).join("")}</ul>` : ""}`;
    const c = (v, k, f) => has(v[k]) ? esc(f ? f(v[k]) : v[k]) : '<span class="mute">미확인</span>', M = (a, b) => `${a}<br><span class="mute">${b}</span>`;
    const R = [["예상 총액", v => { const q = quote(v); return q.total ? `<b>${won(q.total)}</b>` : '<span class="mute">미확인</span>'; }, ""], ["대관료", v => c(v, "rent", won), M(MARKET.rent, MARKET.rentR)], ["식대", v => c(v, "meal", won), M(MARKET.meal, MARKET.mealR)], ["연출과 꽃장식", v => c(v, "deco", n => n ? won(n) : "대관료에 포함"), ""], ["음료와 주류", v => c(v, "drink", n => n ? won(n) : "식대에 포함"), ""], ["보증인원", v => c(v, "guarantee", n => n + "명"), M(MARKET.guarantee, MARKET.guaranteeR)], ["부가세", v => c(v, "vat"), ""], ["주차", v => c(v, "parking"), ""], ["무료 주차", v => c(v, "parkingFee"), ""], ["예식 간격", v => c(v, "interval"), ""], ["금액 출처", v => c(v, "quote"), "참가격"]];
    return top + `<section class="card"><div class="scroll" tabindex="0" role="region" aria-label="식장 비용 비교표"><table><thead><tr><th></th>${on.map(v => `<th scope="col">${esc(v.name)}</th>`).join("")}<th scope="col">강남 시세</th></tr></thead><tbody>${R.map(([l, f, m]) => `<tr><th scope="row">${l}</th>${on.map(v => `<td>${f(v)}</td>`).join("")}<td>${m}</td></tr>`).join("")}</tbody></table></div></section>
    <p class="note">미확인 항목은 총액에 들어가지 않아요. 강남 시세는 <a href="${MARKET.url}" target="_blank" rel="noopener">한국소비자원 참가격</a>의 2026년 10월 중간값이고, 아래 옅은 글씨는 가운데 절반이 속한 범위예요.</p>`;
  },
  sdm() {
    const all = list("sdm"), k = ui.sdm, f = all.filter(x => k === "전체" || x.kind === k), on = f.filter(x => x.status !== "제외").sort((a, b) => (b.status === "계약") - (a.status === "계약")), off = f.filter(x => x.status === "제외");
    const c = list("cost").filter(x => x.cat === "스드메"), rows = [...sdmRows(), ...c], t = list("todo").filter(x => x.cat === "스드메"), pack = all.find(x => x.kind === "패키지" && x.status === "계약");
    const more = ty => `<button class="lnk" data-do="new" data-type="${ty}" data-cat="스드메">추가</button>`, add = l => `<button class="btn soft" data-do="new" data-type="sdm">${l}</button>`;
    const now = KINDS.slice(0, 3).map(x => { const a = all.filter(y => y.kind === x && y.status !== "제외"), d = a.find(y => y.status === "계약") || pack; return `<li><button class="row" data-do="ui" data-key="sdm" data-val="${x}"><span class="grow"><b>${x}</b><span class="sub">${d ? esc(d.name) : a.length ? `후보 ${a.length}곳` : "아직 후보가 없어요"}</span></span>${d ? '<span class="pill p4">계약</span>' : ic("next")}</button></li>`; }).join("");
    return `<div class="chips" role="group" aria-label="스드메 종류">${["전체", ...KINDS].map((x, i) => `<button id="sk-${i}" aria-pressed="${k === x}" data-do="ui" data-key="sdm" data-val="${x}">${x}</button>`).join("")}</div>
    ${k === "전체" ? `<section class="card sum"><span class="sub">계약한 업체와 스드메 비용</span><p class="total">${won(sum(rows, "plan"))}</p><div class="two"><span><i>낸 금액</i>${won(sum(rows, "paid"))}</span><span><i>남은 금액</i>${won(Math.max(0, sum(rows, "plan") - sum(rows, "paid")))}</span></div><p class="sub">업체를 계약으로 바꾸면 전체 비용에도 더해져요.</p></section>${card("준비 상황", `<ul class="rows">${now}</ul>`)}` : ""}
    <section class="wide"><div class="head out"><h2>${k === "전체" ? "업체 후보" : k + " 후보"}</h2>${on.length ? '<button class="lnk" data-do="new" data-type="sdm">추가</button>' : ""}</div>${on.length ? `<ul class="vlist">${on.map(sdmCard).join("")}</ul>` : `<div class="card"><div class="empty"><p>마음에 드는 업체를 적어 두면 견적과 날짜를 함께 볼 수 있어요.</p>${add("업체 추가")}</div></div>`}</section>
    ${SDM_ASK[k] ? card("상담 때 물어볼 것", `<ul class="rows">${SDM_ASK[k].map(x => `<li class="row"><span class="grow">${x}</span></li>`).join("")}</ul>`) : ""}
    ${k === "전체" ? card("할 일", t.length ? rowsOf([...t.filter(x => !x.done).sort(todoSort), ...t.filter(x => x.done)], todoRow) : empty("등록한 할 일이 없어요.", "todo", "할 일 추가", "스드메"), t.length ? more("todo") : "") + card("그 밖의 비용", c.length ? rowsOf(c, costRow) : empty("부케나 헬퍼 비용처럼 따로 드는 돈을 적어 두세요.", "cost", "비용 추가", "스드메"), c.length ? more("cost") : "") : ""}
    ${off.length ? `<section class="wide"><div class="head out"><h2>제외한 업체</h2></div><ul class="vlist">${off.map(sdmCard).join("")}</ul></section>` : ""}`;
  },
  guests() {
    const S = SIDES.map(s => { const a = guestsOf(s); return { s, a, n: heads(a), G: sideGroups(s).map(g => { const m = a.filter(x => gName(x) === g); return { g, m, n: heads(m) }; }) }; }), all = list("guest"), total = S[0].n + S[1].n;
    const top = `<div class="seg wide" role="group" aria-label="하객 나눠 보기">${[["전체", total], ...S.map(x => [x.s, x.n])].map(([k, n]) => `<button id="sd-${k}" aria-pressed="${ui.side === k}" data-do="ui" data-key="side" data-val="${k}">${k === "전체" ? k : k + " 쪽"} ${n}명</button>`).join("")}</div>`;
    if (ui.side === "전체") {
      const mx = Math.max(1, ...S.flatMap(x => x.G.map(g => g.n))), vs = inPlay().filter(v => +v.guarantee), by = k => all.filter(x => (x.rsvp || RSVP[0]) === k).reduce((n, x) => n + (+x.count || 1), 0), inv = all.filter(x => x.invite === "전달함").length;
      return top + `<section class="card sum wide"><span class="sub">예상 하객</span><p class="total">${total}명</p>${total ? `<div class="bar" aria-hidden="true">${S.filter(x => x.n).map(x => `<i style="flex:${x.n};background:${SCOL[x.s]}"></i>`).join("")}</div><div class="leg gl">${S.map(x => `<span><i class="dot" style="background:${SCOL[x.s]}"></i>${x.s} 쪽 ${x.n}명, ${Math.round(x.n / total * 100)}%</span>`).join("")}</div>` : '<p class="sub">신랑 쪽과 신부 쪽을 나눠 이름을 적으면 인원을 바로 비교할 수 있어요.</p>'}
      ${all.length ? `<div class="two four">${[["참석", by("참석")], ["미정", by("미정")], ["불참", by("불참")]].map(([k, n]) => `<span><i>${k}</i>${n}명</span>`).join("")}<span><i>청첩장 전달</i>${inv} / ${all.length}</span></div><p class="sub">예상 하객에는 불참으로 표시한 사람이 빠져 있어요.</p>` : ""}</section>
      ${S.map(x => card(`<i class="dot" style="background:${SCOL[x.s]}"></i>${x.s} 쪽`, x.a.length ? `<ul class="gbars">${x.G.filter(g => g.m.length).map(g => `<li><button data-do="goside" data-side="${x.s}" data-g="${esc(g.g)}"><span class="head"><span>${esc(g.g)}</span><b class="num">${g.n}명</b></span><span class="bar" aria-hidden="true"><i style="width:${g.n / mx * 100}%;background:${SCOL[x.s]}"></i></span></button></li>`).join("")}</ul>` : `<div class="empty"><p>아직 적은 이름이 없어요.</p><button class="btn soft" data-do="ui" data-key="side" data-val="${x.s}">${x.s} 쪽 적기</button></div>`, `<b class="num">${x.n}명</b>`)).join("")}
      ${total && vs.length ? `<section class="card wide"><h2>식장 보증인원과 비교</h2><ul class="gbars">${vs.map(v => { const d = total - v.guarantee; return `<li><a href="#${esc(v.id)}"><span class="head"><span>${esc(v.name)}</span><b class="num">${total} / ${+v.guarantee}명</b></span><span class="bar" aria-hidden="true"><i style="width:${Math.min(100, total / v.guarantee * 100)}%;background:var(--sky)"></i></span><span class="sub">${d < 0 ? `보증인원보다 ${-d}명 적어요.` : d ? `보증인원보다 ${d}명 많아요.` : "보증인원과 같아요."}</span></a></li>`; }).join("")}</ul></section>` : ""}`;
    }
    const x = S.find(y => y.s === ui.side);
    return top + `<div class="gtool wide"><button class="btn white" data-do="paste">시트에서 붙여넣기</button><button class="btn white" data-do="grp" data-side="${x.s}" data-g="">그룹 추가</button></div>
    <div class="gcols wide">${x.G.map(({ g, m, n }) => { const k = encodeURIComponent(g); return `<section class="card gcard" id="g-${k}" style="--c:${SCOL[x.s]}"><div class="head"><h2>${esc(g)}</h2><span class="gh"><b class="num">${n}명</b><button class="icb" data-do="grp" data-side="${x.s}" data-g="${esc(g)}" aria-label="${esc(g)} 그룹 고치기">${ic("pen")}</button></span></div>${m.length ? `<ul class="gnames">${m.map(y => `<li><button class="r${RSVP.indexOf(y.rsvp || RSVP[0])}" data-do="edit" data-type="guest" data-id="${esc(y.id)}" aria-label="${esc([y.name, y.count > 1 && y.count + "명", y.rsvp || RSVP[0], y.invite === "전달함" && "청첩장 전달함"].filter(Boolean).join(", "))}">${esc(y.name)}${y.count > 1 ? ` <b>${y.count}명</b>` : ""}${y.invite === "전달함" ? ic("mail") : ""}</button></li>`).join("")}</ul>` : ""}<form class="gq" data-side="${x.s}" data-g="${esc(g)}"><input id="gq-${k}" data-q aria-label="${esc(g)}에 이름 추가" placeholder="이름 적기" autocomplete="off" enterkeyhint="done"><button class="btn soft">추가</button></form></section>`; }).join("")}</div>
    <p class="note wide">쉼표로 여러 명을 한 번에 적을 수 있어요. "외가 10명"처럼 적으면 10명으로 계산해요. 이름을 누르면 참석 여부와 청첩장을 표시할 수 있어요.</p>`;
  },
  schedule() {
    const a = allEvents(), [y, m] = ui.month.split("-").map(Number), first = new Date(y, m - 1, 1).getDay(), days = new Date(y, m, 0).getDate(), t = today(), hit = {};
    a.forEach(e => (hit[e.at.slice(0, 10)] ||= []).push(e));
    const cells = Array(first).fill("<span></span>").concat(Array.from({ length: days }, (_, i) => { const d = `${ui.month}-${pad(i + 1)}`, h = hit[d]; return `<button id="d-${d}" class="${d === t ? "today" : ""}" aria-pressed="${ui.day === d}" aria-label="${m}월 ${i + 1}일${h ? `, 일정 ${h.length}개` : ""}" data-do="day" data-val="${d}">${i + 1}${h ? "<i></i>" : ""}</button>`; })).join("");
    const up = a.filter(e => dayDiff(e.at) >= 0), past = a.filter(e => dayDiff(e.at) < 0).reverse(), sel = hit[ui.day] || [];
    return `<section class="card"><div class="head"><button class="icb" id="m-prev" data-do="month" data-val="-1" aria-label="이전 달">${ic("back")}</button><h2>${y}년 ${m}월</h2><button class="icb" id="m-next" data-do="month" data-val="1" aria-label="다음 달">${ic("next")}</button></div><div class="cal"><div class="wk" aria-hidden="true">${[..."일월화수목금토"].map(d => `<span>${d}</span>`).join("")}</div><div class="ds">${cells}</div></div></section>
    ${ui.day ? card(when(ui.day), sel.length ? rowsOf(sel, eventRow) : empty("이날은 일정이 없어요.", "event", "이날 일정 추가"), '<button class="lnk" data-do="day" data-val="">전체 보기</button>')
      : card("다가오는 일정", up.length ? rowsOf(up, eventRow) : empty("잡힌 일정이 없어요.", "event", "일정 추가")) + (past.length ? card("지난 일정", rowsOf(past, eventRow)) : "")}
    <p class="note">식장 상담과 잔금 날짜는 달력에 자동으로 표시돼요.</p>`;
  },
  money() {
    const s = settings(), vs = list("venue").filter(v => v.status !== "제외"), rows = budgetRows(), plan = sum(rows, "plan"), paid = sum(rows, "paid"), left = (s.budget || 0) - plan;
    const cs = [...new Set([...cats("cost"), ...rows.map(r => r.cat || "기타")])].map((n, i) => [n, rows.filter(r => (r.cat || "기타") === n), TONES[i % TONES.length]]).filter(x => x[1].length), whole = Math.max(plan, s.budget || 0);
    return `<section class="card sum"><span class="sub">예상 합계</span><p class="total">${won(plan)}</p>
    ${plan ? `<div class="bar" aria-hidden="true">${cs.map(([, r, t]) => `<i style="width:${sum(r, "plan") / whole * 100}%;background:${t}"></i>`).join("")}</div>` : ""}
    ${s.budget ? `<p class="sub ${left < 0 ? "bad" : ""}">예산 ${won(s.budget)}${left < 0 ? `보다 ${won(-left)} 많아요.` : ` 중 ${won(left)} 남아요.`}</p>` : '<button class="btn soft" data-do="edit" data-type="settings" data-id="settings">전체 예산 정하기</button>'}
    <div class="two"><span><i>낸 금액</i>${won(paid)}</span><span><i>남은 금액</i>${won(Math.max(0, plan - paid))}</span></div></section>
    ${vs.length && !vs.some(v => v.status === "계약") ? `<section class="card"><label>합계에 넣어 볼 식장<select id="base">${optHtml([["", "넣지 않음"], ...vs.map(v => [v.id, `${v.name}, ${won(quote(v).total)}`])], s.baseVenue)}</select></label></section>` : ""}
    ${cs.map(([n, r, t]) => card(`<span class="dot" style="background:${t}"></span>${esc(n)}`, rowsOf(r, costRow), `<b>${won(sum(r, "plan"))}</b>`)).join("")}
    ${list("cost").length ? "" : card("", empty("스드메, 예물, 신혼여행처럼 식장 밖에서 드는 비용을 적어 두면 전체 합계를 볼 수 있어요.", "cost", "비용 추가"))}`;
  },
  todo() {
    const a = list("todo"), names = ["전체", ...cats("todo").filter(c => a.some(t => (t.cat || "기타") === c))]; if (!names.includes(ui.todo)) ui.todo = "전체";
    const f = a.filter(t => ui.todo === "전체" || (t.cat || "기타") === ui.todo), on = f.filter(t => !t.done).sort(todoSort), off = f.filter(t => t.done).sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0)), p = f.length ? off.length / f.length * 100 : 0;
    return `${names.length > 2 ? `<div class="chips" role="group" aria-label="분류">${names.map((n, i) => `<button id="tc-${i}" aria-pressed="${ui.todo === n}" data-do="ui" data-key="todo" data-val="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}
    ${f.length ? `<section class="card prog"><div class="head"><h2>${on.length ? `${on.length}개 남았어요` : "모두 끝냈어요"}</h2><span class="sub">${f.length}개 중 ${off.length}개 완료</span></div><div class="bar" aria-hidden="true"><i style="width:${p}%"></i></div></section>` : ""}
    ${card("", on.length ? rowsOf(on, todoRow) : empty("남은 할 일이 없어요.", "todo", "할 일 추가"))}${off.length ? card("끝낸 일", rowsOf(off, todoRow)) : ""}`;
  },
  cat(n) {
    const c = list("cost").filter(x => (x.cat || "기타") === n), t = list("todo").filter(x => (x.cat || "기타") === n), more = ty => `<button class="lnk" data-do="new" data-type="${ty}" data-cat="${esc(n)}">추가</button>`;
    return `<section class="cathead"><span class="ci">${ic(CATICON[n])}</span><span><span class="sub">예상 비용</span><b class="total">${won(sum(c, "plan"))}</b><span class="sub">낸 금액 ${won(sum(c, "paid"))}</span></span></section>
    ${card("할 일", t.length ? rowsOf([...t.filter(x => !x.done).sort(todoSort), ...t.filter(x => x.done)], todoRow) : empty("등록한 할 일이 없어요.", "todo", "할 일 추가", n), t.length ? more("todo") : "")}
    ${card("비용", c.length ? rowsOf(c, costRow) : empty("등록한 비용이 없어요.", "cost", "비용 추가", n), c.length ? more("cost") : "")}`;
  },
  ask(v) {
    const vs = list("venue").filter(x => x.status !== "제외" || x.id === v.id), G = askList(), [n, all] = askCount(v), left = ui.askLeft === "left";
    const row = q => { const x = askVal(v, q), on = askDone(v, q), id = esc(v.id), others = vs.filter(o => o.id !== v.id && askVal(o, q));
      return `<li class="qa"><div class="qh">${q.f ? `<span class="check" role="img" aria-label="${on ? "답 있음" : "답 없음"}" data-on="${on}"></span>` : `<button class="check" role="checkbox" aria-checked="${on}" aria-label="${esc(q.t)} 확인" data-do="asked" data-id="${id}" data-k="${esc(q.k)}"></button>`}<b>${esc(q.t)}</b>${q.mine ? `<button class="lnk" data-do="del" data-id="${esc(q.k)}">삭제</button>` : ""}</div><div class="qb">${q.tip ? `<p class="sub">${q.tip}</p>` : ""}${q.f ? `<button class="ans" data-do="edit" data-type="venue" data-id="${id}" data-focus="${q.f}">${x ? `<span>${esc(x)}</span>` : '<span class="mute">식장 정보에 적기</span>'}${ic("pen")}</button>` : `<textarea rows="1" id="a-${esc(q.k)}" data-a="${esc(q.k)}" data-id="${id}" aria-label="${esc(q.t)} 답" placeholder="들은 답 적기">${esc(x)}</textarea>`}${others.map(o => `<p class="sub"><b>${esc(o.name)}</b> ${esc(askVal(o, q))}</p>`).join("")}</div></li>`; };
    const show = G.filter(([g]) => ui.ask === "전체" || ui.ask === g).map(([g, q]) => [g, q, left ? q.filter(x => !askDone(v, x)) : q]).filter(x => x[2].length || !left);
    return `${vs.length > 1 ? `<nav class="chips" aria-label="식장 고르기">${vs.map(o => `<a href="#ask/${esc(o.id)}"${o.id === v.id ? ' aria-current="page"' : ""}>${esc(o.name)}</a>`).join("")}</nav>` : ""}<section class="card"><div class="head"><h2>${esc(v.name)}</h2><b class="hot">${n} / ${all}</b></div><div class="bar" aria-hidden="true"><i style="width:${n / all * 100}%"></i></div></section>
    ${seg("askLeft", [["all", "모든 질문"], ["left", `남은 질문 ${all - n}개`]], "질문 보기 방식")}<div class="chips" role="group" aria-label="질문 분류">${["전체", ...G.map(x => x[0])].map((g, i) => `<button id="aq-${i}" aria-pressed="${ui.ask === g}" data-do="ui" data-key="ask" data-val="${g}">${g}</button>`).join("")}</div>
    ${show.map(([g, q, r]) => `<section class="card"><div class="head"><h2>${g}</h2><span class="sub">${q.filter(x => askDone(v, x)).length} / ${q.length}</span></div><ul class="rows">${r.map(row).join("")}</ul><form class="gq aq" data-g="${g}"><input id="aq-new-${ASKS.findIndex(x => x[0] === g)}" data-q maxlength="120" autocomplete="off" aria-label="${g} 질문 추가" placeholder="우리 질문 추가"><button class="btn soft">추가</button></form></section>`).join("") || card("", '<p class="sub">남은 질문이 없어요.</p>')}
    <p class="note">취소와 환급 기준은 2025년 12월에 바뀐 <a href="https://www.korea.kr/news/policyNewsView.do?newsId=148956738" target="_blank" rel="noopener">소비자분쟁해결기준</a>과 <a href="https://www.easylaw.go.kr/CSA/template/hwp/csm/1894/2-3-2-4/parsed/content.view.html" target="_blank" rel="noopener">예식장 표준약관 안내</a>를 따랐어요. 권고 기준이라 계약서에 다르게 적혀 있으면 계약서가 먼저예요.</p>`;
  },
  settings() {
    const s = settings(), cl = list("cat").filter(c => CATS[c.group]), G = { cost: "비용", todo: "할 일", event: "일정" };
    return card("기본 정보", `<dl>${[["예식일", s.weddingOn ? when(s.weddingOn) : "미정"], ["전체 예산", s.budget ? won(s.budget) : "미정"], ["신랑", s.groom || "미정"], ["신부", s.bride || "미정"]].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`, '<button class="lnk" data-do="edit" data-type="settings" data-id="settings">고치기</button>')
    + card("직접 만든 분류", `${cl.length ? `<ul class="rows">${cl.map(c => `<li class="row"><span class="grow"><b>${esc(c.name)}</b><span class="sub">${G[c.group]}</span></span><button class="lnk" data-do="del" data-id="${esc(c.id)}">삭제</button></li>`).join("")}</ul>` : '<p class="sub">아직 없어요. 비용 분류를 추가하면 홈 화면에도 나와요.</p>'}
    <form id="catform"><label>추가할 곳<select id="cat-group">${optHtml(Object.entries(G), "cost")}</select></label><label>분류 이름<input id="cat-name" maxlength="20" placeholder="예: 부모님 선물"></label><button class="btn soft">분류 추가</button></form>`)
    + card("저장과 공유", `<p>${state === "cloud" ? "두 사람의 기록이 실시간으로 공유되고 있어요." : "지금은 이 기기에만 저장돼요. 두 사람이 같은 기록을 보려면 공유 저장소를 연결해야 해요."}</p>
    <div class="btns">${state === "cloud" && cloudReady && !Object.keys(items).length && Object.keys(readLocal()).length ? '<button class="btn main" data-do="upload">이 기기의 기록 올리기</button>' : ""}<button class="btn soft" data-do="export">백업 파일 받기</button><label class="btn soft file">백업 파일 불러오기<input id="import" type="file" accept="application/json,.json"></label></div>`);
  },
  venue(v) {
    const A = askCount(v), url = safeUrl(v.link), D = r => `<dl>${r.filter(x => has(x[1])).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x).replace(/\d{2,4}-\d{3,4}-\d{4}/g, '<span class="nw">$&</span>')}</dd></div>`).join("")}</dl>`;
    const body = {
      talk: () => card("상담", D([["상담 접수일", when(v.applyOn)], ["상담 예정일", when(v.consultAt) || "아직 안 잡음"], ["상담 가능", v.hours], ["전화번호", v.phone]])) + `<section class="card fl"><div class="pad"><div class="head"><h2>상담 질문</h2><b class="hot">${A[0]} / ${A[1]}</b></div><p class="sub">식장에서 물어볼 질문과 알아 둘 점을 모았어요. 들은 답을 바로 적을 수 있어요.</p><div class="bar" aria-hidden="true"><i style="width:${A[0] / A[1] * 100}%"></i></div></div><a class="flush" href="#ask/${esc(v.id)}">질문 보고 답 적기</a></section>`,
      cost: () => `<section class="card fl"><div class="pad">${receipt(v)}<p class="sub">${esc(v.quote || "출처 미기재")} 기준${v.vat === "별도" ? ", 부가세 10%를 더한 금액이에요." : !v.vat || v.vat === "확인 전" ? ", 부가세 포함 여부는 확인 전이에요." : ", 부가세가 포함된 금액이에요."}</p>${D([["계약금", has(v.deposit) ? won(v.deposit) : ""], ["낸 금액", has(v.paid) ? won(v.paid) : ""]])}</div>${v.status === "제외" ? "" : `<button class="flush" data-do="calc" data-id="${esc(v.id)}" data-n="0">비용 계산하기</button>`}</section>`,
      info: () => card("주차와 위치", D([["주차", v.parking || "미확인"], ["주차 요금", v.parkingFee || "미확인"], ["주소", v.address], ["가까운 역", v.station]])) + card("예식", D([["예식 간격", v.interval || "미확인"], ["예식 시간", v.slots], ["남은 날짜", v.openDates], [esc(people()[1]) + " 점수", v.groomScore && v.groomScore + "점"], [esc(people()[2]) + " 점수", v.brideScore && v.brideScore + "점"], ["메모", v.memo]]))
    };
    return `<section class="vhead"><p class="sub">${esc(v.station || "")}</p><div class="acts">${v.phone ? `<a href="${tel(v.phone)}"><span>${ic("phone")}</span>전화</a>` : ""}<a href="https://map.naver.com/p/search/${encodeURIComponent(v.name)}" target="_blank" rel="noopener"><span>${ic("pin")}</span>지도</a>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener"><span>${ic("globe")}</span>홈페이지</a>` : ""}<button data-do="edit" data-type="venue" data-id="${esc(v.id)}"><span>${ic("pen")}</span>고치기</button></div></section>
    <section class="card"><div class="head"><h2>진행 상태</h2></div><div class="chips in" role="group" aria-label="진행 상태">${STATUS.map((s, i) => `<button id="st-${i}" aria-pressed="${(v.status || "접수 전") === s}" data-do="status" data-id="${esc(v.id)}" data-val="${s}">${s}</button>`).join("")}</div></section>
    ${seg("vtab", [["talk", "상담"], ["cost", "비용"], ["info", "주차와 예식"]], "식장 정보")}${body[ui.vtab]()}`;
  }
};

let lastRoute = null, composing = false;
function render(force) {
  let r = "home"; try { r = decodeURIComponent(location.hash.slice(1)) || "home"; } catch {} if (r === "cat/스드메") r = "sdm";
  const v = items[r], el = $("#view"), locked = state !== "local" && state !== "cloud", isV = v && v.type === "venue", cat = r.startsWith("cat/") ? r.slice(4) : "", av = r.startsWith("ask/") && items[r.slice(4)]?.type === "venue" ? items[r.slice(4)] : null;
  const page = isV || av ? "venues" : cat ? "home" : V[r] && !["venue", "cat", "ask"].includes(r) ? r : "home", sub = isV || av || cat || page === "settings" || page === "money", tab = page === "money" ? "calc" : page;
  // 계산기에 숫자를 적거나 눈금자를 미는 중이면 화면을 새로 그리지 않고 숫자만 바꾼다.
  if (!force && page === "calc" && lastRoute === r && !locked && cur() && $("#rc") && (drag || calcKey === shape() || el.contains(document.activeElement) && document.activeElement.matches("#num,[data-x]"))) return live();
  // 상담 답을 적는 중에는 화면을 그대로 두고, 칸을 나간 직후에는 누른 버튼이 사라지지 않게 잠깐 기다린다.
  if (!force && av && lastRoute === r && !locked) { if (document.activeElement?.matches("[data-a]")) return; const w = hold - Date.now(); if (w > 0) { clearTimeout(render.t); render.t = setTimeout(render, w); return; } }
  // 한글을 조합하는 중에 화면을 새로 그리면 글자가 끊긴다. 조합이 끝나면 그린다.
  if (!force && composing && lastRoute === r && document.activeElement?.matches("[data-q]")) return;
  document.body.classList.toggle("locked", locked);
  $("#tabs").hidden = locked; $("#add").hidden = locked || (sub && page !== "money") || page === "calc";
  const title = av ? "상담 질문" : isV ? v.name : cat || { settings: "설정", home: "우리 결혼 준비", calc: "비용 계산", money: "전체 비용", guests: "하객 명단" }[page] || TABS.find(t => t[0] === page)[1];
  $("header").className = sub ? "sub-h" : ""; 
  $("header").innerHTML = locked ? "<h1>우리웨딩</h1>" : `${sub ? `<a class="icb" href="#${av ? esc(av.id) : isV ? "venues" : page === "money" ? "calc" : "home"}" aria-label="뒤로">${ic("back")}</a>` : ""}<h1>${page === "home" && !sub ? `<span class="sub">${when(today())}</span>` : ""}${esc(title)}</h1>${page === "calc" ? '<a class="btn soft" href="#money">전체 비용</a>' : ""}${sub ? "" : `<a class="icb" href="#settings" aria-label="설정">${ic("gear")}</a>`}`;
  if (state === "nokey") { if (!$("#keyform")) el.innerHTML = `<section class="card gate"><img src="cover.jpg" alt=""><h2>우리 둘 링크로 열어 주세요</h2><p class="sub">링크를 복사해 아래에 붙여 넣어도 돼요.</p><form id="keyform"><label>우리 둘 링크<input id="key" autocomplete="off" autocapitalize="off" spellcheck="false"></label><p class="err" role="alert">${esc(cloudError)}</p><button class="btn main">열기</button></form></section>`; return; }
  if (locked) { el.innerHTML = `<section class="card gate"><img src="cover.jpg" alt=""><h2>${state === "error" ? "연결하지 못했어요" : "불러오는 중"}</h2><p class="sub">${esc(cloudError)}</p></section>`; return; }
  const moved = lastRoute !== null && lastRoute !== r, act = document.activeElement, focus = !moved && el.contains(act) && act.id, keep = ["cat-name", "cat-group"].map(i => [i, $("#" + i)?.value]), sx = moved ? [] : [...el.querySelectorAll(".chips,.scroll,.hs-list")].map(x => [x.className, x.scrollLeft]), typed = moved ? [] : [...el.querySelectorAll("[data-q]")].filter(x => x.value).map(x => [x.id, x.value]);
  if (moved) ui.base = null; const sig = !moved && el.contains(act) && act.dataset.do && JSON.stringify(act.dataset);
  el.dataset.page = sub && page !== "money" ? "one" : page; el.innerHTML = av ? V.ask(av) : isV ? V.venue(v) : cat ? V.cat(cat) : V[page]();
  if (page === "calc" && $("#rc")) live(); if (av) el.querySelectorAll("[data-a]").forEach(grow);
  if (sig && !focus) [...el.querySelectorAll("[data-do]")].find(x => JSON.stringify(x.dataset) === sig)?.focus({ preventScroll: true });
  typed.forEach(([i, x]) => { const n = document.getElementById(i); if (n) n.value = x; });
  keep.forEach(([i, x]) => { if (x && $("#" + i)) $("#" + i).value = x; }); if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  sx.forEach(([c, x]) => { const n = el.querySelector("." + c.split(" ").join(".")); if (n) n.scrollLeft = x; });
  if (!sx.length) { const c = el.querySelector(".chips [aria-pressed=true]"); if (c) c.parentNode.scrollLeft = c.offsetLeft - c.parentNode.offsetLeft - 60; }
  $("#tabs").innerHTML = `<div class="brand"><img src="cover.jpg" alt=""><b>우리웨딩</b></div>` + TABS.map(([k, l, i]) => `<a href="#${k}"${k === tab ? ' aria-current="page"' : ""}>${ic(i)}${l}</a>`).join("");
  if (moved) { scrollTo(0, 0); el.focus({ preventScroll: true }); el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); } lastRoute = r;
}
let tt; function toast(m, label, fn) { const t = $("#toast"); t.textContent = m; if (label) { const b = document.createElement("button"); b.textContent = label; b.onclick = () => { t.className = ""; fn(); }; t.append(b); } t.className = "on"; clearTimeout(tt); tt = setTimeout(() => t.className = "", label ? 7000 : 2500); }

/* ---------- 동작 ---------- */
document.addEventListener("click", e => {
  const op = e.target.closest("[data-op]"); if (op) { const n = $("#num"); if (document.activeElement !== n) n.focus(); n.setRangeText(op.dataset.op, n.selectionStart, n.selectionEnd, "end"); n.dispatchEvent(new Event("input", { bubbles: true })); return; }
  const b = e.target.closest("[data-do]"); if (!b) return; const { do: act, id, type } = b.dataset, d = $("#dlg");
  if (["calc", "undo", "zero", "vat", "xadd", "xdel", "per"].includes(act)) {
    if (document.activeElement.matches("#num,[data-x]")) document.activeElement.blur();
    const v = act === "calc" ? null : cur(), k = STEPS[ui.cs].k; let top = false;
    if (act === "calc") {
      if (k === "extra" && location.hash === "#calc") { const x = cur(), full = (x.extras || []).filter(y => y.name || y.amount || y.s); if (full.length !== (x.extras || []).length) edit({ extras: full }); }
      flush(); top = ui.cs !== +b.dataset.n; ui.cv = id; ui.cs = +b.dataset.n; if (location.hash !== "#calc") { location.hash = "calc"; return; }
    }
    if (act === "undo") edit({ ...ui.base.p });
    if (act === "zero") edit({ [k]: v[k] === 0 ? "" : 0 });
    if (act === "vat") edit({ vat: b.dataset.val });
    if (act === "xadd") edit({ extras: [...(v.extras || []), { name: "", s: "", amount: 0, per: "한 번" }] });
    if (act === "xdel") edit({ extras: v.extras.filter((_, i) => i !== +b.dataset.i) });
    if (act === "per") setExtra(+b.dataset.i, { per: b.dataset.val });
    render(true); if (top) scrollTo(0, 0); if (act === "xadd") [...document.querySelectorAll('#view [data-x="name"]')].at(-1).focus(); return;
  }
  if (act === "new") { if (d.open) d.close(); openForm(type, null, type === "guest" ? guestPreset() : type === "sdm" ? sdmPreset() : b.dataset.cat ? { cat: b.dataset.cat } : type === "event" && ui.day && location.hash === "#schedule" ? { at: ui.day + "T12:00" } : null); }
  if (act === "edit") openForm(type, id, null, b.dataset.focus);
  if (act === "ui") { ui[b.dataset.key] = b.dataset.val; render(); }
  if (act === "goside") { ui.side = b.dataset.side; render(); document.getElementById("g-" + encodeURIComponent(b.dataset.g))?.scrollIntoView(); }
  if (act === "grp") openGroup(b.dataset.side, b.dataset.g);
  if (act === "paste") openPaste();
  if (act === "grp-del") {
    const { side, g } = $("#grpform").dataset, m = guestsOf(side).filter(x => gName(x) === g), cat = list("cat").filter(c => c.group === "guest-" + side && c.name === g), hide = settings().guestHide || [];
    d.close(); many([...m.map(x => [x.id, null]), ...dropGroup(side, g)]);
    toast(m.length ? `${g} 그룹과 이름 ${m.length}개를 삭제했어요.` : "그룹을 삭제했어요.", "되돌리기", () => many([...m, ...cat].map(x => [x.id, x]).concat(GGROUPS.includes(g) ? [["settings", { type: "settings", guestHide: hide }]] : [])));
  }
  if (act === "day") { ui.day = ui.day === b.dataset.val ? "" : b.dataset.val; render(); }
  if (act === "month") { const [y, m] = ui.month.split("-").map(Number); ui.month = ymd(new Date(y, m - 1 + +b.dataset.val, 1)).slice(0, 7); ui.day = ""; render(); }
  if (act === "asked") put(id, { ["k_" + b.dataset.k]: b.getAttribute("aria-checked") !== "true" });
  if (act === "status") put(id, { status: b.dataset.val });
  if (act === "close") d.close();
  if (act === "form-del") { d.close(); del(d.dataset.id); if (location.hash.slice(1) === d.dataset.id) location.hash = "venues"; }
  if (act === "del") del(id);
  if (act === "toggle") put(id, { done: !items[id].done });
  if (act === "x-add") { $("#xs").insertAdjacentHTML("beforeend", xRow()); $("#xs").lastElementChild.querySelector("input").focus(); }
  if (act === "x-del") b.closest(".xrow").remove();
  if (act === "upload") { for (const x of Object.values(readLocal())) put(x.id, x); toast("이 기기의 기록을 올렸어요."); }
  if (act === "export") { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.values(items), null, 1)], { type: "application/json" })); a.download = `우리웨딩-백업-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
});
$("#add").onclick = () => { const t = { venues: "venue", sdm: "sdm", guests: "guest", schedule: "event", money: "cost", todo: "todo" }[location.hash.slice(1)]; t ? openForm(t, null, t === "guest" ? guestPreset() : t === "sdm" ? sdmPreset() : t === "event" && ui.day ? { at: ui.day + "T12:00" } : t === "todo" && ui.todo !== "전체" ? { cat: ui.todo } : null) : openPicker(); };
$("#dlg").addEventListener("click", e => { if (e.target.id === "dlg" && $("#dlg .pick")) e.target.close(); });
document.addEventListener("input", e => { const t = e.target; if (t.dataset.won !== undefined) { const n = t.value.replace(/\D/g, "").slice(0, 12), neg = t.dataset.x && t.value.trim().startsWith("-") ? "-" : ""; t.value = neg + (n && (+n).toLocaleString("ko-KR")); } });
document.addEventListener("change", async e => {
  const t = e.target;
  if (t.dataset.group) { const l = t.closest("label").nextElementSibling; l.hidden = t.value !== "+"; if (!l.hidden) l.querySelector("input").focus(); }
  if (t.id === "base") put("settings", { type: "settings", baseVenue: t.value });
  if (t.id === "import" && t.files[0]) {
    try { const a = JSON.parse(await t.files[0].text()); const ok = a.filter(x => x && typeof x.id === "string" && /^[\w-]+$/.test(x.id) && ["venue", "sdm", "guest", "event", "todo", "cost", "cat", "ask", "settings"].includes(x.type)); if (!ok.length) throw 0; ok.forEach(x => put(x.id, x)); toast(`기록 ${ok.length}개를 불러왔어요.`); }
    catch { toast("우리웨딩 백업 파일이 아니에요."); }
  }
});
document.addEventListener("compositionstart", () => { composing = true; });
document.addEventListener("compositionend", e => { composing = false; if (e.target.matches("[data-q]")) setTimeout(() => { if (!composing) render(); }); });
document.addEventListener("focusout", e => { if (composing && e.target.matches("[data-q]")) composing = false; });
document.addEventListener("paste", e => { if (!e.target.matches("[data-q]")) return; const t = e.clipboardData.getData("text"); if (!/[\n\t]/.test(t.trim())) return; e.preventDefault(); e.target.setRangeText(t.trim().split(/[\r\n\t]+/).filter(Boolean).join(", "), e.target.selectionStart, e.target.selectionEnd, "end"); });
["input", "change"].forEach(n => document.addEventListener(n, e => { if (e.target.closest("#pasteform")) previewPaste(); }));
document.addEventListener("submit", async e => {
  if (e.target.matches(".aq")) { e.preventDefault(); const i = e.target.querySelector("input"), n = i.value.trim(); composing = false; i.focus(); if (!n) return; i.value = ""; put(newId("ask"), { type: "ask", group: e.target.dataset.g, name: n, createdAt: Date.now() }); return; }
  if (e.target.matches(".gq")) { e.preventDefault(); const { side, g } = e.target.dataset, i = e.target.querySelector("input"), a = readNames(i.value); composing = false; i.focus(); if (!a.length) return; i.value = ""; addGuests(side, a.map(x => ({ ...x, group: g }))); if (a.length > 1) toast(`${a.length}개를 넣었어요.`); }
  if (e.target.id === "pasteform") { e.preventDefault(); const f = e.target, side = f.elements.side.value, x = readSheet(f.elements.t.value, side); if (!x.rows.length) return; $("#dlg").close(); ui.side = side;
    // 비어 있던 쪽에 시트를 넣으면 시트에 없는 기본 그룹은 빈 카드로 남지 않게 숨긴다. 그룹 추가에서 다시 만들 수 있다.
    const hide = guestsOf(side).length ? [] : GGROUPS.filter(g => !x.groups.includes(g)).map(g => side + ":" + g);
    addGuests(side, x.rows, hide.length ? [["settings", { type: "settings", guestHide: [...new Set([...(settings().guestHide || []), ...hide])] }]] : []); toast(`${side} 쪽에 이름 ${x.rows.length}개를 넣었어요.`); }
  if (e.target.id === "grpform") {
    e.preventDefault(); const f = e.target, { side, g } = f.dataset, n = f.elements.g.value.trim(), to = f.elements.side.value, err = f.querySelector(".err"); if (!n) { err.textContent = "그룹 이름을 적어 주세요."; return; }
    if (n === g && to === side) return $("#dlg").close();
    const there = sideGroups(to).includes(n); if (!g && there) { err.textContent = "이미 있는 그룹이에요."; return; }
    const m = g ? guestsOf(side).filter(x => gName(x) === g) : [], hide = new Set(settings().guestHide || []), R = m.map(x => [x.id, { group: n, side: to }]);
    // 숨김 목록은 한 기록에 들어 있어서 빼기와 넣기를 한 번에 계산한다.
    if (g && GGROUPS.includes(g)) hide.add(side + ":" + g); hide.delete(to + ":" + n);
    if (g) R.push(...dropGroup(side, g).filter(x => x[0] !== "settings")); if (!there) R.push(...makeGroup(to, n).filter(x => x[0] !== "settings"));
    if (JSON.stringify([...hide]) !== JSON.stringify(settings().guestHide || [])) R.push(["settings", { type: "settings", guestHide: [...hide] }]);
    $("#dlg").close(); ui.side = to; many(R); toast("저장했어요.");
  }
  if (e.target.id === "catform") { e.preventDefault(); const g = $("#cat-group").value, n = $("#cat-name").value.trim(); if (!n) return toast("분류 이름을 적어 주세요."); if (cats(g).includes(n)) return toast("이미 있는 분류예요."); $("#cat-name").value = ""; addCat(g, n); toast("분류를 추가했어요."); }
  if (e.target.id === "keyform") { e.preventDefault(); const k = ($("#key").value.match(/[a-f0-9]{40}/) || [])[0]; if (!k) { e.target.querySelector(".err").textContent = "링크 전체를 붙여 넣어 주세요."; return; } location.replace(location.pathname + "?k=" + k); }
});
/* 비용 계산 입력 */
document.addEventListener("pointerdown", e => {
  if (e.target.closest("[data-op]")) e.preventDefault();
  const r = e.target.closest("#ruler"); if (r) { if (document.activeElement.id === "num") document.activeElement.blur(); drag = { x: e.clientX, y: e.clientY, v: +cur()[STEPS[ui.cs].k] || 0, on: false }; r.setPointerCapture(e.pointerId); }
});
document.addEventListener("pointermove", e => { if (!drag) return; const dx = e.clientX - drag.x; if (!drag.on) { if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - drag.y)) return; drag.on = true; } setVal(drag.v - dx / 13 * STEPS[ui.cs].step); });
["pointerup", "pointercancel"].forEach(n => document.addEventListener(n, () => { if (drag) { drag = null; flush(); } }));
document.addEventListener("focusin", e => { if (e.target.id === "num") { const n = cur()[STEPS[ui.cs].k]; e.target.value = has(n) ? (+n).toLocaleString("ko-KR") : ""; e.target.select(); } });
document.addEventListener("focusout", e => {
  if (e.target.id !== "num" || !STEPS[ui.cs].step) return; const s = STEPS[ui.cs], n = cur()?.[s.k], h = $("#hint"); e.target.value = has(n) ? fmt(s, +n) : "";
  if (h.classList.contains("bad")) { h.className = "hint"; h.textContent = "식이 맞지 않아 이전 값을 그대로 뒀어요."; }
});
document.addEventListener("keydown", e => {
  if (e.target.id === "num" && e.key === "Enter") e.target.blur();
  if (e.target.id === "ruler") { const s = STEPS[ui.cs], k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (k) { e.preventDefault(); setVal((+cur()[s.k] || 0) + k * s.step); } }
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.id === "num") { const s = STEPS[ui.cs], n = calc(t.value), h = $("#hint"), bad = t.value.trim() && (n === null || n < 0 || n > 1e11); h.className = "hint" + (bad ? " bad" : ""); h.textContent = bad ? "식을 끝까지 적어 주세요. 예: 11만+5천" : isExpr(t.value) || /[만억천백]/.test(t.value) ? "= " + fmt(s, n) : ""; if (!bad) { edit({ [s.k]: n ?? "" }); live(); } }
  if (t.dataset.i && t.matches("#view [data-x]")) { setExtra(+t.dataset.i, t.dataset.x === "s" ? { s: t.value, amount: calc(t.value) || 0 } : { name: t.value }); live(); }
});
document.addEventListener("input", e => { const t = e.target; if (!t.matches("[data-a]")) return; grow(t); ans = { id: t.dataset.id, k: t.dataset.a, v: t.value.trim() }; clearTimeout(ansT); ansT = setTimeout(saveAns, 700); });
document.addEventListener("focusout", e => { if (!e.target.matches("[data-a]")) return; hold = Date.now() + 350; saveAns(); setTimeout(render, 360); });
addEventListener("resize", () => document.querySelectorAll("[data-a]").forEach(grow));
addEventListener("resize", ruler); addEventListener("pagehide", flush);

addEventListener("hashchange", () => { flush(); if ($("#dlg").open) $("#dlg").close(); render(); });
addEventListener("storage", e => { if (e.key === KEY && !cloud && state === "local") { items = readLocal(); render(); } });
document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); else render(); });

/* ---------- 시작 ---------- */
if (window.FIREBASE_CONFIG) startCloud(window.FIREBASE_CONFIG);
else {
  items = readLocal(); render();
  let fresh = false; try { fresh = localStorage.getItem(KEY) === null; } catch {}
  if (fresh && (location.protocol === "file:" || ["localhost", "127.0.0.1"].includes(location.hostname))) { const s = document.createElement("script"); s.src = "../첫기록.js"; s.onload = () => { for (const x of window.FIRST_RECORDS || []) items[x.id] = x; writeLocal(); render(); }; document.head.append(s); }
}
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
