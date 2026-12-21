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
let items = {}, cloud = null, state = "local"; // local | nokey | loading | cloud | error
let cloudReady = false, cloudError = "";
const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const writeLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { toast("이 기기에 저장하지 못했습니다. 저장 공간을 확인해 주세요."); } };
const list = t => Object.values(items).filter(x => x.type === t).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const settings = () => items.settings || {};
const cloudFail = e => toast(e && e.code === "permission-denied" ? "저장 권한이 없습니다. 우리 둘 링크로 다시 열어 주세요." : "저장하지 못했습니다. 다시 시도해 주세요.");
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
    cloud = { set: (id, p) => F.setDoc(at(id), p, { merge: true }), del: id => F.deleteDoc(at(id)) };
    F.onSnapshot(F.collection(db, "rooms", key, "items"), { includeMetadataChanges: true }, s => {
      items = {}; s.forEach(d => { items[d.id] = d.data(); });
      cloudReady = !s.metadata.fromCache; state = "cloud"; render();
    }, e => {
      cloud = null; state = "error";
      if (e.code === "permission-denied") { try { localStorage.removeItem(ROOM); } catch {} state = "nokey"; cloudError = "링크가 맞지 않습니다. 링크 전체를 다시 확인해 주세요."; }
      else cloudError = "기록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.";
      render();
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
function openForm(type, id, preset, focusKey) {
  const F = FORMS[type], cur = { ...preset, ...(items[id] || {}) }, isNew = !items[id] && type !== "settings";
  const html = F.fields().map(([k, label, t, req, group]) => {
    if (k === "#") return `<div class="grp">${label}</div>`;
    const v = cur[k], a = `id="f-${k}" name="${k}"${req ? " required" : ""}`;
    if (t === "extras") return `<div class="fld"><span>${label}</span><div id="xs">${(v || []).map(xRow).join("")}</div><button type="button" class="btn" data-do="x-add">항목 추가</button></div>`;
    let f;
    if (Array.isArray(t)) { const o = has(v) && !t.some(x => (Array.isArray(x) ? x[0] : x) === v) ? [...t, v] : t; f = `<select ${a}${group ? ` data-group="${group}"` : ""}>${optHtml(o, v)}${group ? '<option value="+">새 분류 추가</option>' : ""}</select>`; }
    if (Array.isArray(t) && t.length <= 3 && !group && k !== "venueId") { const o = t.map(x => Array.isArray(x) ? x : [x, x]), c = o.some(x => x[0] === v) ? v : o[0][0]; if (!has(v) || c === v) return `<fieldset><legend>${esc(label)}</legend><div class="seg">${o.map(([x, l]) => `<label><input type="radio" name="${k}" value="${esc(x)}"${x === c ? " checked" : ""}><span>${esc(l)}</span></label>`).join("")}</div></fieldset>`; }
    if (f) ; else if (t === "area") f = `<textarea ${a}>${esc(v)}</textarea>`;
    else if (t === "won") f = wonIn(v, a);
    else if (t === "int") f = `<input ${a} inputmode="numeric" data-won value="${esc(v)}">`;
    else f = `<input ${a} type="${t}" value="${esc(v)}" autocomplete="off">`;
    return `<label>${esc(label)}${f}</label>${group ? `<label hidden>새 분류 이름<input id="f-${k}-new" maxlength="20"></label>` : ""}`;
  }).join("");
  const d = $("#dlg");
  d.innerHTML = `<form novalidate><span class="grab"></span><h2 id="dlg-title">${F.title} ${isNew ? "추가" : "고치기"}</h2>${html}<p class="err" role="alert"></p><div class="act"><button type="button" class="btn" data-do="close">취소</button>${isNew || type === "settings" ? "" : '<button type="button" class="btn bad" data-do="form-del">삭제</button>'}<button class="btn main">저장</button></div></form>`;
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
  if (focusKey) { const x = form.elements[focusKey], n = x?.length && !x.tagName ? x[0] : x; if (n) { n.focus({ preventScroll: true }); (n.closest("fieldset,label") || n).scrollIntoView({ block: "center" }); } }
}
const addCat = (group, name) => put(newId("cat"), { type: "cat", group, name, createdAt: Date.now() });
function openPicker() {
  $("#dlg").innerHTML = `<div class="pick"><span class="grab"></span><h2 id="dlg-title">무엇을 추가할까요</h2><div class="pg">${["venue", "event", "todo", "cost"].map(t => `<button type="button" data-do="new" data-type="${t}"><span class="ci">${ic(TYPEICON[t])}</span>${FORMS[t].title}</button>`).join("")}</div><button type="button" class="btn soft" data-do="close">닫기</button></div>`;
  $("#dlg").showModal();
}

/* ---------- 아이콘 ---------- */
const I = {
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  hall: '<path d="M3 20.500h18M4.500 20v-8.500a7.500 7.500 0 0 1 15 0V20M9 20v-7a3 3 0 0 1 6 0v7"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M15.5 15h2"/>',
  check: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-4.9"/>',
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
  tag: '<path d="M4 5v6l9 9 7-7-9-9H5a1 1 0 0 0-1 1z"/><circle cx="8.500" cy="8.500" r="1.200"/>'
};
const ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n] || I.tag}</svg>`;
const CATICON = { "식장": "hall", "스드메": "dress", "예복과 한복": "suit", "예물과 예단": "ring", "신혼여행": "plane", "신혼집과 혼수": "sofa", "청첩장": "mail" };
const TONES = ["#1e7b4f", "#5bb0d9", "#8ccfa6", "#2f86b5", "#14523a", "#a9d6ec", "#4f9f76", "#7fa9bb"];

/* ---------- 화면 ---------- */
const ui = { venues: "list", vtab: "talk", todo: "전체", month: today().slice(0, 7), day: "" };
const TABS = [["home", "홈", "home"], ["venues", "식장", "hall"], ["schedule", "일정", "cal"], ["money", "비용", "wallet"], ["todo", "할 일", "check"]];
const TYPEICON = { venue: "hall", event: "cal", todo: "check", cost: "wallet" };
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
  ...list("cost").filter(c => c.due).map(c => ({ at: c.due, title: c.title + " 잔금", sub: has(c.plan) ? won(Math.max(0, c.plan - (c.paid || 0))) : "", type: "cost", id: c.id })),
  settings().weddingOn && { at: settings().weddingOn, title: "예식일", sub: "", type: "settings", id: "settings" }].filter(x => x && x.at).sort((a, b) => a.at.localeCompare(b.at));
const opener = (e, cls, inner) => e.type === "venue" ? `<a class="${cls}" href="#${esc(e.id)}">${inner}</a>` : `<button class="${cls}" data-do="edit" data-type="${e.type}" data-id="${esc(e.id)}">${inner}</button>`;
const eventRow = e => `<li>${opener(e, "row", `<span class="date"><b>${+e.at.slice(8, 10)}</b>${+e.at.slice(5, 7)}월</span><span class="grow"><b>${esc(e.title)}</b><span class="sub">${esc([when(e.at), e.sub].filter(Boolean).join(", "))}</span></span><span class="dd">${dday(e.at)}</span>`)}</li>`;
const costRow = c => `<li>${opener(c, "row", `<span class="grow"><b>${esc(c.title)}</b><span class="sub">${esc(["낸 금액 " + won(c.paid), c.due && when(c.due) + " 잔금"].filter(Boolean).join(", "))}</span></span><span class="num">${has(c.plan) ? won(c.plan) : "미정"}</span>`)}</li>`;
const rowsOf = (a, f) => `<ul class="rows">${a.map(f).join("")}</ul>`;
const tel = p => "tel:" + esc(p.replace(/[^\d+]/g, ""));
const sum = (r, k) => r.reduce((n, c) => n + (+c[k] || 0), 0);
function budgetRows() {
  const vs = list("venue").filter(v => v.status !== "제외"), base = vs.find(v => v.status === "계약") || vs.find(v => v.id === settings().baseVenue);
  return [...(base ? [{ id: base.id, type: "venue", title: base.name, cat: "식장", plan: quote(base).total, paid: base.paid }] : []), ...list("cost")];
}
const venueCard = v => { const q = quote(v); return `<li class="vcard"><a href="#${esc(v.id)}"><span class="vtop">${pill(v.status)}<span class="sub">${esc(v.station || "")}</span></span><b class="vname">${esc(v.name)}</b><span class="vinfo"><span><i>상담</i>${v.consultAt ? esc(when(v.consultAt)) : v.applyOn && v.status === "접수 전" ? esc(when(v.applyOn)) + " 접수" : "날짜 미정"}</span><span><i>${esc(v.quote || "예상 비용")}</i>${q.total ? won(q.total) : "미확인"}</span></span></a></li>`; };

const V = {
  home() {
    const s = settings(), todos = list("todo").filter(t => !t.done).sort(todoSort), ev = allEvents().filter(e => dayDiff(e.at) >= 0), n = ev[0], nv = n && items[n.id], vs = list("venue").filter(v => v.status !== "제외");
    return `<button class="hero" data-do="edit" data-type="settings" data-id="settings"><span><span class="hk">${s.weddingOn ? "예식까지" : "우리 결혼 준비"}</span><b>${s.weddingOn ? dday(s.weddingOn) : "예식일 미정"}</b><span class="hs">${s.weddingOn ? when(s.weddingOn) : "눌러서 날짜 정하기"}</span></span><img src="cover.jpg" alt="옆을 보는 갈색 말"></button>
    ${n ? `<section class="nextc">${opener(n, "nmain", `<span class="nk">다음 일정<em>${dday(n.at)}</em></span><b>${esc(n.title)}</b><span>${when(n.at)}</span>`)}${n.type === "venue" && nv?.phone ? `<a class="btn white" href="${tel(nv.phone)}">${ic("phone")}전화 걸기</a>` : ""}</section>` : ""}
    <ul class="cats">${cats("cost").map(c => { const k = list("todo").filter(t => !t.done && t.cat === c).length; return `<li><a href="#${c === "식장" ? "venues" : "cat/" + encodeURIComponent(c)}"><span class="ci">${ic(CATICON[c])}${k ? `<em aria-label="남은 할 일 ${k}개">${k}</em>` : ""}</span>${esc(c)}</a></li>`; }).join("")}</ul>
    ${card("지금 할 일", todos.length ? rowsOf(todos.slice(0, 4), todoRow) : empty("남은 할 일이 없습니다.", "todo", "할 일 추가"), `<a class="lnk" href="#todo">전체 ${todos.length}개</a>`)}
    <section><div class="head out"><h2>식장 후보</h2><a class="lnk" href="#venues">모두 보기</a></div>${vs.length ? `<ul class="hs-list">${vs.map(venueCard).join("")}</ul>` : card("", empty("아직 등록한 식장이 없습니다.", "venue", "식장 추가"))}</section>
    ${ev.length > 1 ? card("다가오는 일정", rowsOf(ev.slice(1, 4), eventRow), '<a class="lnk" href="#schedule">달력 보기</a>') : ""}`;
  },
  venues() {
    const vs = list("venue"), on = vs.filter(v => v.status !== "제외"), off = vs.filter(v => v.status === "제외");
    if (!vs.length) return card("", empty("마음에 드는 식장을 등록하면 비용을 나란히 비교할 수 있습니다.", "venue", "식장 추가"));
    const top = seg("venues", [["list", "목록"], ["compare", "비용 비교"]], "식장 보기 방식");
    if (ui.venues === "list") return top + `<ul class="vlist">${on.map(venueCard).join("")}</ul>${off.length ? `<div class="head out"><h2>제외한 식장</h2></div><ul class="vlist dim">${off.map(venueCard).join("")}</ul>` : ""}`;
    const c = (v, k, f) => has(v[k]) ? esc(f ? f(v[k]) : v[k]) : '<span class="mute">미확인</span>', M = (a, b) => `${a}<br><span class="mute">${b}</span>`;
    const R = [["예상 총액", v => { const q = quote(v); return q.total ? `<b>${won(q.total)}</b>` : '<span class="mute">미확인</span>'; }, ""], ["대관료", v => c(v, "rent", won), M(MARKET.rent, MARKET.rentR)], ["식대", v => c(v, "meal", won), M(MARKET.meal, MARKET.mealR)], ["음주류", v => c(v, "drink", won), ""], ["보증인원", v => c(v, "guarantee", n => n + "명"), M(MARKET.guarantee, MARKET.guaranteeR)], ["부가세", v => c(v, "vat"), ""], ["주차", v => c(v, "parking"), ""], ["무료 주차", v => c(v, "parkingFee"), ""], ["예식 간격", v => c(v, "interval"), ""], ["금액 출처", v => c(v, "quote"), "참가격"]];
    return top + `<section class="card"><div class="scroll" tabindex="0" role="region" aria-label="식장 비용 비교표"><table><thead><tr><th></th>${on.map(v => `<th scope="col">${esc(v.name)}</th>`).join("")}<th scope="col">강남 시세</th></tr></thead><tbody>${R.map(([l, f, m]) => `<tr><th scope="row">${l}</th>${on.map(v => `<td>${f(v)}</td>`).join("")}<td>${m}</td></tr>`).join("")}</tbody></table></div></section>
    <p class="note">미확인 항목은 총액에 들어가지 않습니다. 강남 시세는 <a href="${MARKET.url}" target="_blank" rel="noopener">한국소비자원 참가격</a>의 2026년 10월 중간값이고, 아래 옅은 글씨는 가운데 절반이 속한 범위입니다.</p>`;
  },
  schedule() {
    const a = allEvents(), [y, m] = ui.month.split("-").map(Number), first = new Date(y, m - 1, 1).getDay(), days = new Date(y, m, 0).getDate(), t = today(), hit = {};
    a.forEach(e => (hit[e.at.slice(0, 10)] ||= []).push(e));
    const cells = Array(first).fill("<span></span>").concat(Array.from({ length: days }, (_, i) => { const d = `${ui.month}-${pad(i + 1)}`, h = hit[d]; return `<button id="d-${d}" class="${d === t ? "today" : ""}" aria-pressed="${ui.day === d}" aria-label="${m}월 ${i + 1}일${h ? `, 일정 ${h.length}개` : ""}" data-do="day" data-val="${d}">${i + 1}${h ? "<i></i>" : ""}</button>`; })).join("");
    const up = a.filter(e => dayDiff(e.at) >= 0), past = a.filter(e => dayDiff(e.at) < 0).reverse(), sel = hit[ui.day] || [];
    return `<section class="card"><div class="head"><button class="icb" id="m-prev" data-do="month" data-val="-1" aria-label="이전 달">${ic("back")}</button><h2>${y}년 ${m}월</h2><button class="icb" id="m-next" data-do="month" data-val="1" aria-label="다음 달">${ic("next")}</button></div><div class="cal"><div class="wk" aria-hidden="true">${[..."일월화수목금토"].map(d => `<span>${d}</span>`).join("")}</div><div class="ds">${cells}</div></div></section>
    ${ui.day ? card(when(ui.day), sel.length ? rowsOf(sel, eventRow) : empty("이날은 일정이 없습니다.", "event", "이날 일정 추가"), '<button class="lnk" data-do="day" data-val="">전체 보기</button>')
      : card("다가오는 일정", up.length ? rowsOf(up, eventRow) : empty("잡힌 일정이 없습니다.", "event", "일정 추가")) + (past.length ? card("지난 일정", rowsOf(past, eventRow)) : "")}
    <p class="note">식장 상담과 잔금 날짜는 달력에 자동으로 표시됩니다.</p>`;
  },
  money() {
    const s = settings(), vs = list("venue").filter(v => v.status !== "제외"), rows = budgetRows(), plan = sum(rows, "plan"), paid = sum(rows, "paid"), left = (s.budget || 0) - plan;
    const cs = [...new Set([...cats("cost"), ...rows.map(r => r.cat || "기타")])].map((n, i) => [n, rows.filter(r => (r.cat || "기타") === n), TONES[i % TONES.length]]).filter(x => x[1].length), whole = Math.max(plan, s.budget || 0);
    return `<section class="card sum"><span class="sub">예상 합계</span><p class="total">${won(plan)}</p>
    ${plan ? `<div class="bar" aria-hidden="true">${cs.map(([, r, t]) => `<i style="width:${sum(r, "plan") / whole * 100}%;background:${t}"></i>`).join("")}</div>` : ""}
    ${s.budget ? `<p class="sub ${left < 0 ? "bad" : ""}">예산 ${won(s.budget)}${left < 0 ? `보다 ${won(-left)} 많습니다.` : ` 중 ${won(left)} 남습니다.`}</p>` : '<button class="btn soft" data-do="edit" data-type="settings" data-id="settings">전체 예산 정하기</button>'}
    <div class="two"><span><i>낸 금액</i>${won(paid)}</span><span><i>남은 금액</i>${won(Math.max(0, plan - paid))}</span></div></section>
    ${vs.length && !vs.some(v => v.status === "계약") ? `<section class="card"><label>합계에 넣어 볼 식장<select id="base">${optHtml([["", "넣지 않음"], ...vs.map(v => [v.id, `${v.name}, ${won(quote(v).total)}`])], s.baseVenue)}</select></label></section>` : ""}
    ${cs.map(([n, r, t]) => card(`<span class="dot" style="background:${t}"></span>${esc(n)}`, rowsOf(r, costRow), `<b>${won(sum(r, "plan"))}</b>`)).join("")}
    ${list("cost").length ? "" : card("", empty("스드메, 예물, 신혼여행처럼 식장 밖에서 드는 비용을 적어 두면 전체 합계를 볼 수 있습니다.", "cost", "비용 추가"))}`;
  },
  todo() {
    const a = list("todo"), names = ["전체", ...cats("todo").filter(c => a.some(t => (t.cat || "기타") === c))]; if (!names.includes(ui.todo)) ui.todo = "전체";
    const f = a.filter(t => ui.todo === "전체" || (t.cat || "기타") === ui.todo), on = f.filter(t => !t.done).sort(todoSort), off = f.filter(t => t.done).sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0)), p = f.length ? off.length / f.length * 100 : 0;
    return `${names.length > 2 ? `<div class="chips" role="group" aria-label="분류">${names.map((n, i) => `<button id="tc-${i}" aria-pressed="${ui.todo === n}" data-do="ui" data-key="todo" data-val="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}
    ${f.length ? `<section class="card prog"><div class="head"><h2>${on.length ? `${on.length}개 남았습니다` : "모두 끝냈습니다"}</h2><span class="sub">${f.length}개 중 ${off.length}개 완료</span></div><div class="bar" aria-hidden="true"><i style="width:${p}%"></i></div></section>` : ""}
    ${card("", on.length ? rowsOf(on, todoRow) : empty("남은 할 일이 없습니다.", "todo", "할 일 추가"))}${off.length ? card("끝낸 일", rowsOf(off, todoRow)) : ""}`;
  },
  cat(n) {
    const c = list("cost").filter(x => (x.cat || "기타") === n), t = list("todo").filter(x => (x.cat || "기타") === n), more = ty => `<button class="lnk" data-do="new" data-type="${ty}" data-cat="${esc(n)}">추가</button>`;
    return `<section class="cathead"><span class="ci">${ic(CATICON[n])}</span><span><span class="sub">예상 비용</span><b class="total">${won(sum(c, "plan"))}</b><span class="sub">낸 금액 ${won(sum(c, "paid"))}</span></span></section>
    ${card("할 일", t.length ? rowsOf([...t.filter(x => !x.done).sort(todoSort), ...t.filter(x => x.done)], todoRow) : empty("등록한 할 일이 없습니다.", "todo", "할 일 추가", n), t.length ? more("todo") : "")}
    ${card("비용", c.length ? rowsOf(c, costRow) : empty("등록한 비용이 없습니다.", "cost", "비용 추가", n), c.length ? more("cost") : "")}`;
  },
  settings() {
    const s = settings(), cl = list("cat"), G = { cost: "비용", todo: "할 일", event: "일정" };
    return card("기본 정보", `<dl>${[["예식일", s.weddingOn ? when(s.weddingOn) : "미정"], ["전체 예산", s.budget ? won(s.budget) : "미정"], ["신랑", s.groom || "미정"], ["신부", s.bride || "미정"]].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`, '<button class="lnk" data-do="edit" data-type="settings" data-id="settings">고치기</button>')
    + card("직접 만든 분류", `${cl.length ? `<ul class="rows">${cl.map(c => `<li class="row"><span class="grow"><b>${esc(c.name)}</b><span class="sub">${G[c.group]}</span></span><button class="lnk" data-do="del" data-id="${esc(c.id)}">삭제</button></li>`).join("")}</ul>` : '<p class="sub">아직 없습니다. 비용 분류를 추가하면 홈 화면에도 나옵니다.</p>'}
    <form id="catform"><label>추가할 곳<select id="cat-group">${optHtml(Object.entries(G), "cost")}</select></label><label>분류 이름<input id="cat-name" maxlength="20" placeholder="예: 부모님 선물"></label><button class="btn soft">분류 추가</button></form>`)
    + card("저장과 공유", `<p>${state === "cloud" ? "두 사람의 기록이 실시간으로 공유되고 있습니다." : "지금은 이 기기에만 저장됩니다. 두 사람이 같은 기록을 보려면 공유 저장소를 연결해야 합니다."}</p>
    <div class="btns">${state === "cloud" && cloudReady && !Object.keys(items).length && Object.keys(readLocal()).length ? '<button class="btn main" data-do="upload">이 기기의 기록 올리기</button>' : ""}<button class="btn soft" data-do="export">백업 파일 받기</button><label class="btn soft file">백업 파일 불러오기<input id="import" type="file" accept="application/json,.json"></label></div>`);
  },
  venue(v) {
    const q = quote(v), A = asks(v), url = safeUrl(v.link), D = r => `<dl>${r.filter(x => has(x[1])).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x).replace(/\d{2,4}-\d{3,4}-\d{4}/g, '<span class="nw">$&</span>')}</dd></div>`).join("")}</dl>`;
    const body = {
      talk: () => card("상담", D([["상담 접수일", when(v.applyOn)], ["상담 예정일", when(v.consultAt) || "아직 안 잡음"], ["상담 가능", v.hours], ["전화번호", v.phone]])) + (A.length ? card(`상담 때 물어볼 것 ${A.length}개`, `<p class="sub">질문을 누르면 답을 적는 칸이 열립니다. 답을 적은 질문은 목록에서 빠집니다.</p><ul class="rows ask">${A.map(([k, x]) => `<li><button class="row" data-do="edit" data-type="venue" data-id="${esc(v.id)}" data-focus="${k}"><span class="grow">${x}</span>${ic("next")}</button></li>`).join("")}</ul>`) : ""),
      cost: () => `<section class="card"><span class="sub">예상 비용</span><p class="total">${q.total ? won(q.total) : "미확인"}</p><p class="sub">${esc(v.quote || "출처 미기재")} 기준${v.vat === "별도" ? ", 부가세와 봉사료 별도" : !v.vat || v.vat === "확인 전" ? ", 부가세와 봉사료 포함 여부 확인 전" : ", 부가세와 봉사료 포함"}</p>${D([...q.lines.map(([k, n]) => [esc(k), won(n)]), ["계약금", has(v.deposit) ? won(v.deposit) : ""], ["낸 금액", has(v.paid) ? won(v.paid) : ""]])}</section>`,
      info: () => card("주차와 위치", D([["주차", v.parking || "미확인"], ["주차 요금", v.parkingFee || "미확인"], ["주소", v.address], ["가까운 역", v.station]])) + card("예식", D([["예식 간격", v.interval || "미확인"], ["예식 시간", v.slots], ["남은 날짜", v.openDates], [esc(people()[1]) + " 점수", v.groomScore && v.groomScore + "점"], [esc(people()[2]) + " 점수", v.brideScore && v.brideScore + "점"], ["메모", v.memo]]))
    };
    return `<section class="vhead"><p class="sub">${esc(v.station || "")}</p><div class="acts">${v.phone ? `<a href="${tel(v.phone)}"><span>${ic("phone")}</span>전화</a>` : ""}<a href="https://map.naver.com/p/search/${encodeURIComponent(v.name)}" target="_blank" rel="noopener"><span>${ic("pin")}</span>지도</a>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener"><span>${ic("globe")}</span>홈페이지</a>` : ""}<button data-do="edit" data-type="venue" data-id="${esc(v.id)}"><span>${ic("pen")}</span>고치기</button></div></section>
    <section class="card"><div class="head"><h2>진행 상태</h2></div><div class="chips in" role="group" aria-label="진행 상태">${STATUS.map((s, i) => `<button id="st-${i}" aria-pressed="${(v.status || "접수 전") === s}" data-do="status" data-id="${esc(v.id)}" data-val="${s}">${s}</button>`).join("")}</div></section>
    ${seg("vtab", [["talk", "상담"], ["cost", "비용"], ["info", "주차와 예식"]], "식장 정보")}${body[ui.vtab]()}`;
  }
};

let lastRoute = null;
function render() {
  let r = "home"; try { r = decodeURIComponent(location.hash.slice(1)) || "home"; } catch {}
  const v = items[r], el = $("#view"), locked = state !== "local" && state !== "cloud", isV = v && v.type === "venue", cat = r.startsWith("cat/") ? r.slice(4) : "";
  const page = isV ? "venues" : cat ? "home" : V[r] && !["venue", "cat"].includes(r) ? r : "home", sub = isV || cat || page === "settings";
  $("#tabs").hidden = locked; $("#add").hidden = locked || sub;
  const title = isV ? v.name : cat || { settings: "설정", home: "우리웨딩" }[page] || TABS.find(t => t[0] === page)[1];
  $("header").className = sub ? "sub-h" : ""; 
  $("header").innerHTML = locked ? "<h1>우리웨딩</h1>" : `${sub ? `<a class="icb" href="#${isV ? "venues" : "home"}" aria-label="뒤로">${ic("back")}</a>` : ""}<h1>${esc(title)}</h1>${sub ? "" : `<a class="icb" href="#settings" aria-label="설정">${ic("gear")}</a>`}`;
  if (state === "nokey") { if (!$("#keyform")) el.innerHTML = `<section class="card gate"><img src="cover.jpg" alt=""><h2>우리 둘 링크로 열어 주세요</h2><p class="sub">링크를 복사해 아래에 붙여 넣어도 됩니다.</p><form id="keyform"><label>우리 둘 링크<input id="key" autocomplete="off" autocapitalize="off" spellcheck="false"></label><p class="err" role="alert">${esc(cloudError)}</p><button class="btn main">열기</button></form></section>`; return; }
  if (locked) { el.innerHTML = `<section class="card gate"><img src="cover.jpg" alt=""><h2>${state === "error" ? "연결하지 못했습니다" : "불러오는 중"}</h2><p class="sub">${esc(cloudError)}</p></section>`; return; }
  const moved = lastRoute !== null && lastRoute !== r, act = document.activeElement, focus = !moved && el.contains(act) && act.id, keep = ["cat-name", "cat-group"].map(i => [i, $("#" + i)?.value]), sx = moved ? [] : [...el.querySelectorAll(".chips,.scroll,.hs-list")].map(x => [x.className, x.scrollLeft]);
  el.innerHTML = isV ? V.venue(v) : cat ? V.cat(cat) : V[page]();
  keep.forEach(([i, x]) => { if (x && $("#" + i)) $("#" + i).value = x; }); if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  sx.forEach(([c, x]) => { const n = el.querySelector("." + c.split(" ").join(".")); if (n) n.scrollLeft = x; });
  if (!sx.length) { const c = el.querySelector(".chips [aria-pressed=true]"); if (c) c.parentNode.scrollLeft = c.offsetLeft - c.parentNode.offsetLeft - 60; }
  $("#tabs").innerHTML = TABS.map(([k, l, i]) => `<a href="#${k}"${k === page ? ' aria-current="page"' : ""}>${ic(i)}${l}</a>`).join("");
  if (moved) { scrollTo(0, 0); el.focus({ preventScroll: true }); el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); } lastRoute = r;
}
let tt; function toast(m, label, fn) { const t = $("#toast"); t.textContent = m; if (label) { const b = document.createElement("button"); b.textContent = label; b.onclick = () => { t.className = ""; fn(); }; t.append(b); } t.className = "on"; clearTimeout(tt); tt = setTimeout(() => t.className = "", label ? 7000 : 2500); }

/* ---------- 동작 ---------- */
document.addEventListener("click", e => {
  const b = e.target.closest("[data-do]"); if (!b) return; const { do: act, id, type } = b.dataset, d = $("#dlg");
  if (act === "new") { if (d.open) d.close(); openForm(type, null, b.dataset.cat ? { cat: b.dataset.cat } : type === "event" && ui.day && location.hash === "#schedule" ? { at: ui.day + "T12:00" } : null); }
  if (act === "edit") openForm(type, id, null, b.dataset.focus);
  if (act === "ui") { ui[b.dataset.key] = b.dataset.val; render(); }
  if (act === "day") { ui.day = ui.day === b.dataset.val ? "" : b.dataset.val; render(); }
  if (act === "month") { const [y, m] = ui.month.split("-").map(Number); ui.month = ymd(new Date(y, m - 1 + +b.dataset.val, 1)).slice(0, 7); ui.day = ""; render(); }
  if (act === "status") put(id, { status: b.dataset.val });
  if (act === "close") d.close();
  if (act === "form-del") { d.close(); del(d.dataset.id); if (location.hash.slice(1) === d.dataset.id) location.hash = "venues"; }
  if (act === "del") del(id);
  if (act === "toggle") put(id, { done: !items[id].done });
  if (act === "x-add") { $("#xs").insertAdjacentHTML("beforeend", xRow()); $("#xs").lastElementChild.querySelector("input").focus(); }
  if (act === "x-del") b.closest(".xrow").remove();
  if (act === "upload") { for (const x of Object.values(readLocal())) put(x.id, x); toast("이 기기의 기록을 올렸습니다."); }
  if (act === "export") { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.values(items), null, 1)], { type: "application/json" })); a.download = `우리웨딩-백업-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
});
$("#add").onclick = () => { const t = { venues: "venue", schedule: "event", money: "cost", todo: "todo" }[location.hash.slice(1)]; t ? openForm(t, null, t === "event" && ui.day ? { at: ui.day + "T12:00" } : t === "todo" && ui.todo !== "전체" ? { cat: ui.todo } : null) : openPicker(); };
$("#dlg").addEventListener("click", e => { if (e.target.id === "dlg" && $("#dlg .pick")) e.target.close(); });
document.addEventListener("input", e => { const t = e.target; if (t.dataset.won !== undefined) { const n = t.value.replace(/\D/g, "").slice(0, 12); t.value = n && (+n).toLocaleString("ko-KR"); } });
document.addEventListener("change", async e => {
  const t = e.target;
  if (t.dataset.group) { const l = t.closest("label").nextElementSibling; l.hidden = t.value !== "+"; if (!l.hidden) l.querySelector("input").focus(); }
  if (t.id === "base") put("settings", { type: "settings", baseVenue: t.value });
  if (t.id === "import" && t.files[0]) {
    try { const a = JSON.parse(await t.files[0].text()); const ok = a.filter(x => x && typeof x.id === "string" && /^[\w-]+$/.test(x.id) && ["venue", "event", "todo", "cost", "cat", "settings"].includes(x.type)); if (!ok.length) throw 0; ok.forEach(x => put(x.id, x)); toast(`기록 ${ok.length}개를 불러왔습니다.`); }
    catch { toast("우리웨딩 백업 파일이 아닙니다."); }
  }
});
document.addEventListener("submit", async e => {
  if (e.target.id === "catform") { e.preventDefault(); const g = $("#cat-group").value, n = $("#cat-name").value.trim(); if (!n) return toast("분류 이름을 적어 주세요."); if (cats(g).includes(n)) return toast("이미 있는 분류입니다."); $("#cat-name").value = ""; addCat(g, n); toast("분류를 추가했습니다."); }
  if (e.target.id === "keyform") { e.preventDefault(); const k = ($("#key").value.match(/[a-f0-9]{40}/) || [])[0]; if (!k) { e.target.querySelector(".err").textContent = "링크 전체를 붙여 넣어 주세요."; return; } location.replace(location.pathname + "?k=" + k); }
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
