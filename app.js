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
const won = n => { n = Math.round(+n || 0); if (Math.abs(n) < 10000) return n.toLocaleString("ko-KR") + "원";
  const e = Math.floor(n / 1e8), r = n - e * 1e8, m = Math.floor(r / 1e4), w = r % 1e4;
  return [e && e + "억", m && m.toLocaleString("ko-KR") + "만", w && w.toLocaleString("ko-KR")].filter(Boolean).join(" ") + "원"; };
const has = v => v !== undefined && v !== null && v !== "";
const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "";
const newId = t => t + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- 저장: 이 기기 또는 Firebase ---------- */
const KEY = "uri-wedding-items";
let items = {}, cloud = null, state = "local"; // local | login | loading | cloud | error
let cloudReady = false, cloudError = "";
const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const writeLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { toast("이 기기에 저장하지 못했습니다. 저장 공간을 확인해 주세요."); } };
const list = t => Object.values(items).filter(x => x.type === t).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const settings = () => items.settings || {};
const cloudFail = e => toast(e && e.code === "permission-denied" ? "저장 권한이 없습니다. 로그인 계정을 확인해 주세요." : "저장하지 못했습니다. 다시 시도해 주세요.");
function put(id, patch) {
  const p = { ...patch, id, updatedAt: Date.now() };
  if (cloud) { cloud.set(id, p).catch(cloudFail); return; }
  items[id] = { ...items[id], ...p }; writeLocal(); render();
}
function del(id) {
  const old = items[id]; if (!old) return;
  if (cloud) cloud.del(id).catch(cloudFail); else { delete items[id]; writeLocal(); render(); }
  toast("삭제했습니다.", "되돌리기", () => put(id, old));
}
async function startCloud(cfg) {
  state = "loading"; render();
  try {
    const v = "https://www.gstatic.com/firebasejs/11.1.0/firebase-";
    const [A, U, F] = await Promise.all([import(v + "app.js"), import(v + "auth.js"), import(v + "firestore.js")]);
    const app = A.initializeApp(cfg), auth = U.getAuth(app);
    const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
    let stop = null;
    window.signIn = (e, p) => U.signInWithEmailAndPassword(auth, e, p);
    window.signOutNow = () => U.signOut(auth);
    U.onAuthStateChanged(auth, u => {
      if (stop) { stop(); stop = null; }
      items = {}; cloud = null; cloudReady = false; cloudError = "";
      if (!u) { state = "login"; return render(); }
      state = "loading"; render();
      cloud = { set: (id, p) => F.setDoc(F.doc(db, "items", id), p, { merge: true }), del: id => F.deleteDoc(F.doc(db, "items", id)) };
      stop = F.onSnapshot(F.collection(db, "items"), { includeMetadataChanges: true }, s => {
        items = {}; s.forEach(d => { items[d.id] = d.data(); });
        cloudReady = !s.metadata.fromCache; state = "cloud"; render();
      }, e => { cloud = null; state = "error"; cloudError = e.code === "permission-denied" ? "이 계정에는 기록을 볼 권한이 없습니다. Firestore 규칙의 사용자 ID를 확인해 주세요." : "기록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요."; render(); });
    });
  } catch { state = "error"; cloudError = "공유 저장소에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요."; render(); }
}

/* ---------- 기준 정보 ---------- */
const STATUS = ["접수 전", "접수함", "상담 예정", "상담 완료", "계약", "제외"];
const CATS = { cost: ["식장", "스드메", "예복과 한복", "예물과 예단", "신혼여행", "신혼집과 혼수", "청첩장", "기타"],
  todo: ["식장", "스드메", "예복과 한복", "예물과 예단", "신혼여행", "신혼집과 혼수", "청첩장", "기타"],
  event: ["상담", "투어", "계약", "피팅", "촬영", "가족", "기타"] };
const cats = g => [...new Set([...CATS[g], ...list("cat").filter(c => c.group === g).map(c => c.name)])];
const people = () => ["함께", settings().groom || "신랑", settings().bride || "신부"];
const WHO = ["함께", "신랑", "신부"], whoName = w => people()[Math.max(0, WHO.indexOf(w))];
/* 한국소비자원 참가격, 2026년 10월, 서울(강남), 표본 731건 */
const MARKET = { rent: "750만원", rentR: "500만~940만원", meal: "8.8만원", mealR: "7.8만~10만원", guarantee: "200명", guaranteeR: "180~250명", url: "https://www.price.go.kr/tprice/portal/wedding/areaStatisticDetailWH.do" };

function quote(v) {
  const g = +v.guarantee || 0, L = [];
  if (has(v.rent)) L.push(["대관료", +v.rent]);
  if (has(v.deco)) L.push(["연출과 꽃장식", +v.deco]);
  if (has(v.meal) && g) L.push([`식대 ${won(v.meal)} x ${g}명`, v.meal * g]);
  if (has(v.drink) && g) L.push([`음주류 ${won(v.drink)} x ${g}명`, v.drink * g]);
  for (const x of v.extras || []) L.push(x.per === "1인당" ? [`${x.name} ${won(x.amount)} x ${g}명`, x.amount * g] : [x.name, +x.amount]);
  return { lines: L, total: L.reduce((s, l) => s + l[1], 0) };
}
const ASK = [["rent", "대관료는 얼마이고, 날짜와 시간대에 따라 얼마나 달라지나요?"], ["deco", "연출료와 꽃장식은 대관료에 포함인가요, 별도인가요?"], ["meal", "식대는 1인당 얼마이고, 소인 요금은 얼마인가요?"], ["drink", "음주류는 식대에 포함인가요? 별도라면 1인당 얼마인가요?"], ["guarantee", "최소 보증인원은 몇 명이고, 언제까지 바꿀 수 있나요?"], ["vat", "부가세와 봉사료가 포함된 금액인가요?"], ["parking", "주차는 몇 대까지 되고, 혼주와 대절버스 자리는 따로 있나요?"], ["parkingFee", "하객 무료 주차는 몇 시간이고, 초과 요금은 얼마인가요?"], ["deposit", "계약금은 얼마이고, 취소하면 언제까지 얼마를 돌려받나요?"], ["openDates", "원하는 시기에 남은 날짜와 시간은 언제인가요?"]];
const asks = v => ASK.filter(([k]) => !has(v[k]) || v[k] === "확인 전");

/* ---------- 입력 양식 ---------- */
const venueOpts = () => [["", "연결 안 함"], ...list("venue").map(v => [v.id, v.name])];
const FORMS = {
  venue: { title: "식장", fields: () => [
    ["name", "식장 이름", "text", 1], ["status", "진행 상태", STATUS],
    ["#", "상담"], ["applyOn", "상담 접수하는 날", "date"], ["consultAt", "상담 예정일과 시간", "datetime-local"], ["phone", "전화번호", "tel"], ["hours", "상담 가능 시간", "text"], ["link", "예약 또는 홈페이지 주소", "url"],
    ["#", "비용"], ["quote", "금액 출처", ["인터넷 참고가", "상담 견적", "계약 금액"]], ["rent", "대관료", "won"], ["deco", "연출료와 꽃장식(대관료에 포함이면 0)", "won"], ["meal", "식대, 1인당", "won"], ["drink", "음주류, 1인당(식대에 포함이면 0)", "won"], ["guarantee", "보증인원", "int"], ["vat", "부가세와 봉사료", ["확인 전", "포함", "별도"]], ["extras", "추가 비용 항목", "extras"], ["deposit", "계약금", "won"], ["paid", "지금까지 낸 금액", "won"],
    ["#", "주차"], ["parking", "주차 대수와 위치", "text"], ["parkingFee", "무료 시간과 초과 요금", "text"],
    ["#", "위치와 예식"], ["address", "주소", "text"], ["station", "가까운 역", "text"], ["interval", "예식 간격", "text"], ["slots", "예식 시간", "text"], ["openDates", "남은 날짜와 시간", "area"],
    ["#", "우리 평가"], ["groomScore", `${people()[1]} 점수`, ["", "1", "2", "3", "4", "5"]], ["brideScore", `${people()[2]} 점수`, ["", "1", "2", "3", "4", "5"]], ["memo", "메모", "area"]] },
  event: { title: "일정", fields: () => [["title", "일정 이름", "text", 1], ["at", "날짜와 시간", "datetime-local", 1], ["cat", "분류", cats("event"), 0, "event"], ["venueId", "관련 식장", venueOpts()], ["place", "장소", "text"], ["memo", "메모", "area"]] },
  todo: { title: "할 일", fields: () => [["title", "할 일", "text", 1], ["due", "언제까지", "date"], ["urgent", "중요도", ["보통", "급함"]], ["who", "담당", WHO.map(w => [w, whoName(w)])], ["cat", "분류", cats("todo"), 0, "todo"], ["venueId", "관련 식장", venueOpts()], ["memo", "메모", "area"]] },
  cost: { title: "비용", fields: () => [["title", "항목 이름", "text", 1], ["cat", "분류", cats("cost"), 0, "cost"], ["plan", "예상 금액", "won"], ["paid", "지금까지 낸 금액", "won"], ["due", "잔금 치르는 날", "date"], ["memo", "업체와 메모", "area"]] },
  settings: { title: "기본 정보", fields: () => [["weddingOn", "예식일", "date"], ["budget", "전체 예산", "won"], ["groom", "신랑 이름 또는 별명", "text"], ["bride", "신부 이름 또는 별명", "text"]] }
};
const optHtml = (o, v) => o.map(x => { const [k, l] = Array.isArray(x) ? x : [x, x || "아직 없음"]; return `<option value="${esc(k)}"${String(v ?? "") === String(k) ? " selected" : ""}>${esc(l)}</option>`; }).join("");
const wonIn = (v, a) => `<input ${a} inputmode="numeric" autocomplete="off" data-won value="${has(v) ? (+v).toLocaleString("ko-KR") : ""}" placeholder="원 단위로 입력">`;
const xRow = (x = {}) => `<div class="xrow"><input data-x="name" aria-label="항목 이름" placeholder="예: 폐백실" value="${esc(x.name)}">${wonIn(x.amount, 'data-x="amount" aria-label="금액"')}<select data-x="per" aria-label="계산 방식">${optHtml(["한 번", "1인당"], x.per)}</select><button type="button" class="btn" data-do="x-del">빼기</button></div>`;
function openForm(type, id, preset) {
  const F = FORMS[type], cur = { ...preset, ...(items[id] || {}) }, isNew = !items[id] && type !== "settings";
  const html = F.fields().map(([k, label, t, req, group]) => {
    if (k === "#") return `<div class="grp">${label}</div>`;
    const v = cur[k], a = `id="f-${k}" name="${k}"${req ? " required" : ""}`;
    if (t === "extras") return `<div class="fld"><span>${label}</span><div id="xs">${(v || []).map(xRow).join("")}</div><button type="button" class="btn" data-do="x-add">항목 추가</button></div>`;
    let f;
    if (Array.isArray(t)) { const o = has(v) && !t.some(x => (Array.isArray(x) ? x[0] : x) === v) ? [...t, v] : t; f = `<select ${a}${group ? ` data-group="${group}"` : ""}>${optHtml(o, v)}${group ? '<option value="+">새 분류 추가</option>' : ""}</select>`; }
    else if (t === "area") f = `<textarea ${a}>${esc(v)}</textarea>`;
    else if (t === "won") f = wonIn(v, a);
    else if (t === "int") f = `<input ${a} inputmode="numeric" data-won value="${esc(v)}">`;
    else f = `<input ${a} type="${t}" value="${esc(v)}" autocomplete="off">`;
    return `<label>${esc(label)}${f}</label>${group ? `<label hidden>새 분류 이름<input id="f-${k}-new" maxlength="20"></label>` : ""}`;
  }).join("");
  const d = $("#dlg");
  d.innerHTML = `<form novalidate><h2 id="dlg-title">${F.title} ${isNew ? "추가" : "고치기"}</h2>${html}<p class="err" role="alert"></p><div class="act"><button type="button" class="btn" data-do="close">취소</button>${isNew || type === "settings" ? "" : '<button type="button" class="btn bad" data-do="form-del">삭제</button>'}<button class="btn main">저장</button></div></form>`;
  const form = d.querySelector("form"), err = d.querySelector(".err");
  form.onsubmit = e => {
    e.preventDefault(); const out = {};
    for (const [k, label, t, req, group] of F.fields()) {
      if (k === "#") continue;
      if (t === "extras") { out[k] = [...form.querySelectorAll(".xrow")].map(r => { const g = n => r.querySelector(`[data-x=${n}]`).value.trim(); return { name: g("name") || "추가 비용", amount: +g("amount").replace(/\D/g, "") || 0, per: g("per") }; }).filter(x => x.amount || x.name !== "추가 비용"); continue; }
      const el = form.elements[k]; let v = el.value.trim();
      if (group && v === "+") { v = $(`#f-${k}-new`).value.trim(); if (!v) { err.textContent = "새 분류 이름을 적어 주세요."; return; } if (!cats(group).includes(v)) addCat(group, v); }
      if (req && !v) { err.textContent = `${label} 칸을 채워 주세요.`; el.focus(); return; }
      if (t === "won" || t === "int") v = v === "" ? "" : +v.replace(/\D/g, "");
      if (t === "url" && v && !/^https?:\/\//i.test(v)) v = "https://" + v;
      // 바뀐 칸만 저장해야 두 사람이 다른 칸을 동시에 고쳐도 서로 덮어쓰지 않는다.
      out[k] = v;
    }
    const patch = {}; for (const k in out) if (JSON.stringify(out[k]) !== JSON.stringify(cur[k] ?? (Array.isArray(out[k]) ? [] : "")) || (isNew && has(out[k]))) patch[k] = out[k];
    if (type === "venue" && has(patch.consultAt) && ["접수 전", "접수함"].includes(out.status)) patch.status = "상담 예정";
    d.close();
    if (isNew || Object.keys(patch).length) { put(type === "settings" ? "settings" : id || newId(type), { ...patch, type, ...(isNew ? { createdAt: Date.now() } : {}) }); toast("저장했습니다."); }
  };
  d.dataset.id = id || ""; d.showModal(); d.scrollTop = 0;
}
const addCat = (group, name) => put(newId("cat"), { type: "cat", group, name, createdAt: Date.now() });
function openPicker() {
  $("#dlg").innerHTML = `<div class="pick"><h2 id="dlg-title">무엇을 추가할까요</h2>${["venue", "event", "todo", "cost"].map(t => `<button type="button" data-do="new" data-type="${t}">${FORMS[t].title}</button>`).join("")}<button type="button" data-do="close" class="mute">닫기</button></div>`;
  $("#dlg").showModal();
}

/* ---------- 화면 ---------- */
const TABS = [["home", "홈"], ["venues", "식장"], ["schedule", "일정"], ["money", "비용"], ["todo", "할 일"]];
const empty = (msg, type, label) => `<div class="empty"><p>${msg}</p><div class="btns"><button class="btn main" data-do="new" data-type="${type}">${label}</button></div></div>`;
const dueKey = t => t.due || (t.urgent === "급함" ? "0" : "9999");
const todoSort = (a, b) => (b.urgent === "급함") - (a.urgent === "급함") || dueKey(a).localeCompare(dueKey(b)) || (a.createdAt || 0) - (b.createdAt || 0);
const todoRow = t => { const v = items[t.venueId], late = !t.done && t.due && dayDiff(t.due) < 0;
  return `<li class="row ${t.done ? "done" : ""}"><button class="check" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(t.title)} 완료" data-do="toggle" data-id="${esc(t.id)}"></button><button class="grow" data-do="edit" data-type="todo" data-id="${esc(t.id)}"><b>${esc(t.title)}</b><span class="sub ${late ? "bad" : ""}">${esc([t.due ? `${when(t.due)}까지, ${dday(t.due)}` : t.urgent === "급함" ? "지금 바로" : "기한 없음", whoName(t.who), t.cat].filter(Boolean).join(", "))}</span></button>${!t.done && v ? `<a class="lnk" style="margin-block:-6px" href="#${esc(v.id)}">식장 보기</a>` : ""}</li>`; };
const allEvents = () => [
  ...list("event").map(e => ({ at: e.at, title: e.title, sub: [e.cat, e.place || items[e.venueId]?.name].filter(Boolean).join(", "), type: "event", id: e.id })),
  ...list("venue").filter(v => v.status !== "제외").flatMap(v => [v.consultAt && { at: v.consultAt, title: v.name + " 상담", sub: v.address || "", type: "venue", id: v.id }, v.applyOn && v.status === "접수 전" && { at: v.applyOn, title: v.name + " 상담 접수", sub: v.phone || "", type: "venue", id: v.id }]),
  ...list("cost").filter(c => c.due).map(c => ({ at: c.due, title: c.title + " 잔금", sub: has(c.plan) ? won(Math.max(0, c.plan - (c.paid || 0))) : "", type: "cost", id: c.id })),
  settings().weddingOn && { at: settings().weddingOn, title: "예식일", sub: "", type: "settings", id: "settings" }].filter(x => x && x.at).sort((a, b) => a.at.localeCompare(b.at));
const eventRow = e => `<li><${e.type === "venue" ? `a class="row" href="#${esc(e.id)}"` : `button class="row" data-do="edit" data-type="${e.type}" data-id="${esc(e.id)}"`}><span class="grow"><b>${esc(e.title)}</b><span class="sub">${esc([when(e.at), e.sub].filter(Boolean).join(", "))}</span></span><span class="num">${dday(e.at)}</span></${e.type === "venue" ? "a" : "button"}></li>`;

const V = {
  home() {
    const s = settings(), todos = list("todo").filter(t => !t.done).sort(todoSort), ev = allEvents().filter(e => dayDiff(e.at) >= 0).slice(0, 4), vs = list("venue").filter(v => v.status !== "제외");
    return `<div class="cover"><img src="cover.jpg" alt="나무 벽 앞에서 옆을 보는 갈색 말"></div>
    <h1>${s.weddingOn ? `예식까지 ${dday(s.weddingOn)}` : "우리 결혼 준비"}</h1><button class="lnk mute" data-do="edit" data-type="settings" data-id="settings">${s.weddingOn ? when(s.weddingOn) : "예식일 정하기"}</button>
    <section><h2>지금 할 일</h2>${todos.length ? `<ul class="rows">${todos.slice(0, 5).map(todoRow).join("")}</ul>` : empty("남은 할 일이 없습니다.", "todo", "할 일 추가")}</section>
    <section><h2>다가오는 일정</h2>${ev.length ? `<ul class="rows">${ev.map(eventRow).join("")}</ul>` : empty("잡힌 일정이 없습니다.", "event", "일정 추가")}</section>
    <section><h2>식장 후보</h2>${vs.length ? venueRows(vs) : empty("아직 등록한 식장이 없습니다.", "venue", "식장 추가")}</section>`;
  },
  venues() {
    const vs = list("venue"), on = vs.filter(v => v.status !== "제외"), off = vs.filter(v => v.status === "제외");
    const c = (v, k, f) => has(v[k]) ? esc(f ? f(v[k]) : v[k]) : '<span class="mute">미확인</span>';
    const R = [["예상 총액", v => { const q = quote(v); return q.total ? `<b>${won(q.total)}</b>` : '<span class="mute">미확인</span>'; }, ""], ["대관료", v => c(v, "rent", won), `${MARKET.rent}<br><span class="mute">${MARKET.rentR}</span>`], ["식대", v => c(v, "meal", won), `${MARKET.meal}<br><span class="mute">${MARKET.mealR}</span>`], ["음주류", v => c(v, "drink", won), ""], ["보증인원", v => c(v, "guarantee", n => n + "명"), `${MARKET.guarantee}<br><span class="mute">${MARKET.guaranteeR}</span>`], ["부가세", v => c(v, "vat"), ""], ["주차", v => c(v, "parking"), ""], ["무료 주차", v => c(v, "parkingFee"), ""], ["예식 간격", v => c(v, "interval"), ""], ["금액 출처", v => c(v, "quote"), "참가격"]];
    return `<h1>식장</h1>${on.length ? venueRows(on) : empty("마음에 드는 식장을 등록하면 비용을 나란히 비교할 수 있습니다.", "venue", "식장 추가")}
    ${on.length ? `<section><h2>비용 비교</h2><div class="scroll"><table><thead><tr><th></th>${on.map(v => `<th scope="col">${esc(v.name)}</th>`).join("")}<th scope="col">강남 시세</th></tr></thead><tbody>${R.map(([l, f, m]) => `<tr><th scope="row">${l}</th>${on.map(v => `<td>${f(v)}</td>`).join("")}<td>${m}</td></tr>`).join("")}</tbody></table></div>
    <p class="sub" style="margin-top:10px">미확인 항목은 총액에 들어가지 않습니다. 강남 시세는 <a href="${MARKET.url}" target="_blank" rel="noopener">한국소비자원 참가격</a>의 2026년 10월 중간값이고, 아래 회색 글씨는 가운데 절반이 속한 범위입니다.</p></section>` : ""}
    ${off.length ? `<section><h2>제외한 식장</h2>${venueRows(off)}</section>` : ""}`;
  },
  schedule() {
    const a = allEvents(), up = a.filter(e => dayDiff(e.at) >= 0), past = a.filter(e => dayDiff(e.at) < 0).reverse();
    return `<h1>일정</h1><p class="sub">식장 상담과 잔금 날짜는 여기에 자동으로 나옵니다.</p><section><h2>다가오는 일정</h2>${up.length ? `<ul class="rows">${up.map(eventRow).join("")}</ul>` : empty("잡힌 일정이 없습니다.", "event", "일정 추가")}</section>${past.length ? `<section><h2>지난 일정</h2><ul class="rows">${past.map(eventRow).join("")}</ul></section>` : ""}`;
  },
  money() {
    const s = settings(), vs = list("venue").filter(v => v.status !== "제외"), base = vs.find(v => v.status === "계약") || vs.find(v => v.id === s.baseVenue), costs = list("cost");
    const rows = [...(base ? [{ id: base.id, type: "venue", title: base.name, cat: "식장", plan: quote(base).total, paid: base.paid }] : []), ...costs];
    const sum = (r, k) => r.reduce((n, c) => n + (+c[k] || 0), 0), plan = sum(rows, "plan"), paid = sum(rows, "paid"), left = (s.budget || 0) - plan;
    const cs = [...new Set([...cats("cost"), ...rows.map(r => r.cat || "기타")])].map(n => [n, rows.filter(r => (r.cat || "기타") === n)]).filter(x => x[1].length);
    return `<h1>비용</h1><p class="mute">예상 합계</p><p class="total">${won(plan)}</p><p class="sub">낸 금액 ${won(paid)}, 남은 금액 ${won(Math.max(0, plan - paid))}</p>
    ${s.budget ? `<div class="bar"><i style="width:${Math.min(100, plan / s.budget * 100)}%"></i></div><p class="sub ${left < 0 ? "bad" : ""}" style="margin-top:6px">예산 ${won(s.budget)}${left < 0 ? `보다 ${won(-left)} 많습니다.` : ` 중 ${won(left)} 남습니다.`}</p>` : '<button class="lnk" data-do="edit" data-type="settings" data-id="settings">전체 예산 정하기</button>'}
    ${vs.length && !vs.some(v => v.status === "계약") ? `<section><label>합계에 넣어 볼 식장<select id="base">${optHtml([["", "넣지 않음"], ...vs.map(v => [v.id, `${v.name}, ${won(quote(v).total)}`])], s.baseVenue)}</select></label></section>` : ""}
    ${cs.map(([n, r]) => `<section><div class="head"><h2>${esc(n)}</h2><span>${won(sum(r, "plan"))}</span></div><ul class="rows" style="margin-top:8px">${r.map(c => `<li><${c.type === "venue" ? `a class="row" href="#${esc(c.id)}"` : `button class="row" data-do="edit" data-type="cost" data-id="${esc(c.id)}"`}><span class="grow"><b>${esc(c.title)}</b><span class="sub">${esc(["낸 금액 " + won(c.paid), c.due && when(c.due) + " 잔금"].filter(Boolean).join(", "))}</span></span><span class="num">${has(c.plan) ? won(c.plan) : "미정"}</span></${c.type === "venue" ? "a" : "button"}></li>`).join("")}</ul></section>`).join("")}
    ${costs.length ? "" : `<section>${empty("스드메, 예물, 신혼여행처럼 식장 밖에서 드는 비용을 적어 두면 전체 합계를 볼 수 있습니다.", "cost", "비용 추가")}</section>`}`;
  },
  todo() {
    const a = list("todo"), on = a.filter(t => !t.done).sort(todoSort), off = a.filter(t => t.done).sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0));
    const cs = [...new Set([...cats("todo"), ...on.map(t => t.cat || "기타")])].map(n => [n, on.filter(t => (t.cat || "기타") === n)]).filter(x => x[1].length);
    return `<h1>할 일</h1>${on.length ? "" : empty("남은 할 일이 없습니다.", "todo", "할 일 추가")}${cs.map(([n, r]) => `<section><h2>${esc(n)}</h2><ul class="rows">${r.map(todoRow).join("")}</ul></section>`).join("")}${off.length ? `<section><h2>끝낸 일</h2><ul class="rows">${off.map(todoRow).join("")}</ul></section>` : ""}`;
  },
  settings() {
    const s = settings(), cl = list("cat"), G = { cost: "비용", todo: "할 일", event: "일정" };
    return `<h1>설정</h1><section><div class="head"><h2>기본 정보</h2><button class="lnk" data-do="edit" data-type="settings" data-id="settings">고치기</button></div><dl>${[["예식일", s.weddingOn ? when(s.weddingOn) : "미정"], ["전체 예산", s.budget ? won(s.budget) : "미정"], ["신랑", s.groom || "미정"], ["신부", s.bride || "미정"]].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></section>
    <section><h2>직접 만든 분류</h2>${cl.length ? `<ul class="rows">${cl.map(c => `<li class="row"><span class="grow"><b>${esc(c.name)}</b><span class="sub">${G[c.group]}</span></span><button class="lnk" style="margin-block:-6px" data-do="del" data-id="${esc(c.id)}">삭제</button></li>`).join("")}</ul>` : '<p class="sub">아직 없습니다.</p>'}
    <form id="catform" style="padding:14px 0 0"><label>추가할 곳<select id="cat-group">${optHtml(Object.entries(G), "cost")}</select></label><label>분류 이름<input id="cat-name" maxlength="20" placeholder="예: 부모님 선물"></label><button class="btn">분류 추가</button></form></section>
    <section><h2>저장과 공유</h2><p>${state === "cloud" ? "두 사람의 기록이 실시간으로 공유되고 있습니다." : "지금은 이 기기에만 저장됩니다. 두 사람이 같은 기록을 보려면 공유 저장소를 연결해야 합니다."}</p>
    <div class="btns">${state === "cloud" && cloudReady && !Object.keys(items).length && Object.keys(readLocal()).length ? '<button class="btn main" data-do="upload">이 기기의 기록 올리기</button>' : ""}<button class="btn" data-do="export">백업 파일 받기</button><label class="btn" style="display:inline-flex;color:inherit;font-size:16px;cursor:pointer">백업 파일 불러오기<input id="import" type="file" accept="application/json,.json" style="position:absolute;opacity:0;width:1px;min-height:0;height:1px;padding:0"></label>${state === "cloud" ? '<button class="btn" data-do="logout">로그아웃</button>' : ""}</div></section>`;
  },
  venue(v) {
    const q = quote(v), A = asks(v), url = safeUrl(v.link), D = r => r.filter(x => has(x[1])).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join("");
    return `<a class="lnk mute" href="#venues">식장 목록</a><h1 style="margin-top:6px">${esc(v.name)}</h1><p class="sub">${esc([v.status, v.station].filter(Boolean).join(", "))}</p>
    <div class="btns">${v.phone ? `<a class="btn main" href="tel:${esc(v.phone.replace(/[^\d+]/g, ""))}">전화 ${esc(v.phone)}</a>` : ""}${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">홈페이지</a>` : ""}${v.address ? `<a class="btn" href="https://map.naver.com/p/search/${encodeURIComponent(v.name)}" target="_blank" rel="noopener">네이버 지도</a>` : ""}<button class="btn" data-do="edit" data-type="venue" data-id="${esc(v.id)}">고치기</button></div>
    <section><h2>상담</h2><label>진행 상태<select id="status" data-id="${esc(v.id)}">${optHtml(STATUS, v.status)}</select></label><dl style="margin-top:12px">${D([["상담 접수일", when(v.applyOn)], ["상담 예정일", when(v.consultAt) || "아직 안 잡음"], ["상담 가능", v.hours]])}</dl></section>
    <section><h2>예상 비용</h2><p class="total">${q.total ? won(q.total) : "미확인"}</p><p class="sub">${esc(v.quote || "출처 미기재")} 기준${v.vat === "별도" ? ", 부가세와 봉사료 별도" : !v.vat || v.vat === "확인 전" ? ", 부가세와 봉사료 포함 여부 확인 전" : ", 부가세와 봉사료 포함"}</p><dl style="margin-top:12px">${D([...q.lines.map(([k, n]) => [k, won(n)]), ["계약금", has(v.deposit) ? won(v.deposit) : ""], ["낸 금액", has(v.paid) ? won(v.paid) : ""]])}</dl></section>
    <section><h2>주차와 위치</h2><dl>${D([["주차", v.parking || "미확인"], ["주차 요금", v.parkingFee || "미확인"], ["주소", v.address], ["가까운 역", v.station]])}</dl></section>
    <section><h2>예식</h2><dl>${D([["예식 간격", v.interval || "미확인"], ["예식 시간", v.slots], ["남은 날짜", v.openDates], [`${people()[1]} 점수`, v.groomScore && v.groomScore + "점"], [`${people()[2]} 점수`, v.brideScore && v.brideScore + "점"], ["메모", v.memo]])}</dl></section>
    ${A.length ? `<section><h2>상담 때 물어볼 것</h2><p class="sub">아직 비어 있는 칸을 질문으로 모았습니다. 답을 적으면 목록에서 빠집니다.</p><ul class="rows" style="margin-top:10px">${A.map(x => `<li style="padding:12px 0">${x[1]}</li>`).join("")}</ul></section>` : ""}`;
  }
};
const venueRows = vs => `<ul class="rows">${vs.map(v => { const q = quote(v); return `<li><a class="row" href="#${esc(v.id)}"><span class="grow"><b>${esc(v.name)}</b><span class="sub">${esc([v.status, v.consultAt ? when(v.consultAt) + " 상담" : "상담일 미정"].filter(Boolean).join(", "))}</span></span><span class="num">${q.total ? won(q.total) : "비용 미확인"}<br><span class="sub">${esc(v.quote || "")}</span></span></a></li>`; }).join("")}</ul>`;

let lastRoute = null;
function render() {
  const r = decodeURIComponent(location.hash.slice(1)) || "home", v = items[r], el = $("#view"), locked = state !== "local" && state !== "cloud";
  $("header nav").hidden = $("#tabs").hidden = locked;
  if (state === "login") { if (!$("#login")) el.innerHTML = `<div class="cover"><img src="cover.jpg" alt=""></div><h1>우리웨딩</h1><form id="login" style="padding:14px 0"><label>이메일<input id="login-id" type="email" autocomplete="username"></label><label>비밀번호<input id="login-pw" type="password" autocomplete="current-password"></label><p class="err" role="alert"></p><button class="btn main">로그인</button></form>`; return; }
  if (locked) { el.innerHTML = `<h1>${state === "error" ? "연결하지 못했습니다" : "불러오는 중"}</h1><p>${esc(cloudError)}</p>${state === "error" && window.signOutNow ? '<div class="btns"><button class="btn" data-do="logout">로그아웃</button></div>' : ""}`; return; }
  const page = v && v.type === "venue" ? "venues" : V[r] && r !== "venue" ? r : "home";
  const focus = el.contains(document.activeElement) && document.activeElement.id; const keep = ["cat-name", "cat-group"].map(i => [i, $("#" + i)?.value]);
  el.innerHTML = v && v.type === "venue" ? V.venue(v) : V[page]();
  keep.forEach(([i, x]) => { if (x && $("#" + i)) $("#" + i).value = x; }); if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  $("#tabs").innerHTML = TABS.map(([k, l]) => `<a href="#${k}"${k === page ? ' aria-current="page"' : ""}>${l}</a>`).join("");
  if (lastRoute !== null && lastRoute !== r) { scrollTo(0, 0); el.focus({ preventScroll: true }); } lastRoute = r;
}
let tt; function toast(m, label, fn) { const t = $("#toast"); t.textContent = m; if (label) { const b = document.createElement("button"); b.textContent = label; b.onclick = () => { t.className = ""; fn(); }; t.append(b); } t.className = "on"; clearTimeout(tt); tt = setTimeout(() => t.className = "", label ? 7000 : 2500); }

/* ---------- 동작 ---------- */
document.addEventListener("click", e => {
  const b = e.target.closest("[data-do]"); if (!b) return; const { do: act, id, type } = b.dataset, d = $("#dlg");
  if (act === "new") { if (d.open) d.close(); openForm(type, null); }
  if (act === "edit") openForm(type, id);
  if (act === "close") d.close();
  if (act === "form-del") { d.close(); del(d.dataset.id); if (location.hash.slice(1) === d.dataset.id) location.hash = "venues"; }
  if (act === "del") del(id);
  if (act === "toggle") put(id, { done: !items[id].done });
  if (act === "x-add") { $("#xs").insertAdjacentHTML("beforeend", xRow()); $("#xs").lastElementChild.querySelector("input").focus(); }
  if (act === "x-del") b.closest(".xrow").remove();
  if (act === "logout") window.signOutNow?.();
  if (act === "upload") { for (const x of Object.values(readLocal())) put(x.id, x); toast("이 기기의 기록을 올렸습니다."); }
  if (act === "export") { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.values(items), null, 1)], { type: "application/json" })); a.download = `우리웨딩-백업-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
});
$("#add").onclick = () => { const t = { venues: "venue", schedule: "event", money: "cost", todo: "todo" }[location.hash.slice(1)]; t ? openForm(t, null) : openPicker(); };
document.addEventListener("input", e => { const t = e.target; if (t.dataset.won !== undefined) { const n = t.value.replace(/\D/g, "").slice(0, 12); t.value = n && (+n).toLocaleString("ko-KR"); } });
document.addEventListener("change", async e => {
  const t = e.target;
  if (t.dataset.group) { const l = t.closest("label").nextElementSibling; l.hidden = t.value !== "+"; if (!l.hidden) l.querySelector("input").focus(); }
  if (t.id === "status") put(t.dataset.id, { status: t.value });
  if (t.id === "base") put("settings", { type: "settings", baseVenue: t.value });
  if (t.id === "import" && t.files[0]) {
    try { const a = JSON.parse(await t.files[0].text()); const ok = a.filter(x => x && typeof x.id === "string" && /^[\w-]+$/.test(x.id) && ["venue", "event", "todo", "cost", "cat", "settings"].includes(x.type)); if (!ok.length) throw 0; ok.forEach(x => put(x.id, x)); toast(`기록 ${ok.length}개를 불러왔습니다.`); }
    catch { toast("우리웨딩 백업 파일이 아닙니다."); }
  }
});
document.addEventListener("submit", async e => {
  if (e.target.id === "catform") { e.preventDefault(); const g = $("#cat-group").value, n = $("#cat-name").value.trim(); if (!n) return toast("분류 이름을 적어 주세요."); if (cats(g).includes(n)) return toast("이미 있는 분류입니다."); $("#cat-name").value = ""; addCat(g, n); toast("분류를 추가했습니다."); }
  if (e.target.id === "login") { e.preventDefault(); const er = e.target.querySelector(".err"); er.textContent = ""; try { await window.signIn($("#login-id").value.trim(), $("#login-pw").value); } catch (x) { er.textContent = x.code === "auth/network-request-failed" ? "인터넷 연결을 확인해 주세요." : "이메일 또는 비밀번호가 맞지 않습니다."; } }
});
addEventListener("hashchange", () => { if ($("#dlg").open) $("#dlg").close(); render(); });
addEventListener("storage", e => { if (e.key === KEY && !cloud && state === "local") { items = readLocal(); render(); } });
document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });

/* ---------- 시작 ---------- */
if (window.FIREBASE_CONFIG) startCloud(window.FIREBASE_CONFIG);
else {
  items = readLocal(); render();
  let fresh = false; try { fresh = localStorage.getItem(KEY) === null; } catch {}
  if (fresh && (location.protocol === "file:" || ["localhost", "127.0.0.1"].includes(location.hostname))) { const s = document.createElement("script"); s.src = "../첫기록.js"; s.onload = () => { for (const x of window.FIRST_RECORDS || []) items[x.id] = x; writeLocal(); render(); }; document.head.append(s); }
}
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
