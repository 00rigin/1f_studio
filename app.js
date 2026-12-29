"use strict";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  statusBox = $("[role=status]");
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const money = (n) => Number(n).toLocaleString("ko-KR");
const blank = {
  students: [],
  bank: "",
  account: "",
  owner: "",
  template: "{이름}님.\n주물 나왔습니다.\n아래 계좌로 {금액}원 입금 부탁 드려요.",
};
let db,
  data,
  key,
  salt,
  blob,
  draft = {},
  include = false,
  busy = false;
const enc = new TextEncoder(),
  subtle = crypto.subtle;
async function derive(password, s) {
  const base = await subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle.deriveKey(
    { name: "PBKDF2", salt: s, iterations: 600000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
function valid(d) {
  if (
    !Array.isArray(d.students) ||
    !d.students.every(
      (x) =>
        typeof x.name === "string" &&
        x.name.trim() &&
        typeof x.phone === "string" &&
        /^010\d{8}$/.test(x.phone),
    )
  )
    throw Error("이름과 휴대폰 번호 11자리를 확인해 주세요.");
  if (new Set(d.students.map((x) => x.phone)).size !== d.students.length)
    throw Error("이미 등록된 번호예요.");
  if (
    !["bank", "account", "owner", "template"].every(
      (k) => typeof d[k] === "string",
    ) ||
    !d.template.includes("{금액}")
  )
    throw Error("문구에 {금액}을 넣어 주세요.");
}
async function save(d, k = key, s = salt) {
  valid(d);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await subtle.encrypt(
    { name: "AES-GCM", iv },
    k,
    enc.encode(JSON.stringify(d)),
  );
  const next = JSON.stringify({
    salt: [...s],
    iv: [...iv],
    cipher: [...new Uint8Array(bytes)],
  });
  await new Promise((ok, no) => {
    const t = db.transaction("vault", "readwrite"),
      store = t.objectStore("vault");
    store.get(1).onsuccess = (e) => {
      if (e.target.result !== blob) t.abort();
      else store.put(next, 1);
    };
    t.oncomplete = ok;
    t.onabort = () =>
      no(
        Error(
          "저장 실패. 다른 창의 변경이나 저장 공간을 확인하고 다시 열어 주세요.",
        ),
      );
  });
  data = d;
  key = k;
  salt = s;
  blob = next;
}
async function decode(raw, pw) {
  try {
    const obj = JSON.parse(raw),
      s = new Uint8Array(obj.salt),
      k = await derive(pw, s);
    const d = JSON.parse(
      new TextDecoder().decode(
        await subtle.decrypt(
          { name: "AES-GCM", iv: new Uint8Array(obj.iv) },
          k,
          new Uint8Array(obj.cipher),
        ),
      ),
    );
    valid(d);
    if (d.template === "{이름}~~ 주물 나왔어~ {금액}원이야~") d.template = blank.template;
    return [d, k, s];
  } catch {
    throw Error("비밀번호 또는 백업 파일을 확인해 주세요.");
  }
}
function act(selector, fn) {
  $(selector).onclick = async () => {
    if (busy) return;
    busy = true;
    statusBox.textContent = "";
    try {
      await fn();
    } catch (e) {
      statusBox.textContent = e.message;
    } finally {
      busy = false;
    }
  };
}
let statusTimer;
new MutationObserver(() => {
  clearTimeout(statusTimer);
  if (statusBox.textContent) statusTimer = setTimeout(() => { statusBox.textContent = ""; }, 5000);
}).observe(statusBox, { childList: true });
function page(content, tab = -1) {
  statusBox.textContent = "";
  main.innerHTML =
    (tab < 0
      ? ""
      : "<nav>" +
        ["주물비 안내", "수강생", "설정"]
          .map(
            (v, i) =>
              '<button id="n' +
              i +
              '" class="' +
              (tab === i ? "active" : "") +
              '">' +
              v +
              "</button>",
          )
          .join("") +
        "</nav>") + content;
  if (tab >= 0)
    [home, people, settings].forEach((fn, i) => act("#n" + i, () => fn()));
  scrollTo(0, 0);
}
const restoreUI =
  '<details><summary>암호화 백업 복원</summary><input type=file id=file><input type=password placeholder="백업 비밀번호" id=backupPw><button id=restore>복원하기</button></details>';
function restore() {
  act("#restore", async () => {
    const f = $("#file").files[0];
    if (!f || f.size > 5000000)
      throw Error("5MB 이하 백업 파일을 선택해 주세요.");
    const args = await decode(await f.text(), $("#backupPw").value);
    if (confirm("현재 명단과 설정을 덮어쓰고 백업 비밀번호로 변경할까요?")) {
      await save(...args);
      location.reload();
    }
  });
}
function start() {
  page(
    "<h1>주물비 안내</h1><section><small>01　/　PRIVATE STUDIO</small><h2>" +
      (blob ? "잠금 해제" : "공방 비밀번호 만들기") +
      '</h2>명단과 계좌는 이 브라우저에 암호화해 저장해요. 비밀번호는 복구할 수 없어요.<input id=pw type=password placeholder="비밀번호 10자 이상">' +
      (blob
        ? ""
        : '<input id=again type=password placeholder="비밀번호 확인">') +
      "<button class=primary id=open>" +
      (blob ? "열기" : "시작하기") +
      "</button></section>" +
      restoreUI,
  );
  restore();
  act("#open", async () => {
    const pw = $("#pw").value;
    if (blob) [data, key, salt] = await decode(blob, pw);
    else {
      if (pw.trim().length < 10 || pw !== $("#again").value)
        throw Error("10자 이상 동일하게 입력해 주세요.");
      const s = crypto.getRandomValues(new Uint8Array(16));
      await save(blank, await derive(pw, s), s);
    }
    $("#lock").hidden = false;
    home();
  });
}
$("#lock").onclick = () => location.reload();
const req = indexedDB.open("1f-studio", 1);
req.onupgradeneeded = () => req.result.createObjectStore("vault");
req.onerror = () => (statusBox.textContent = "저장소를 열 수 없어요.");
req.onsuccess = () => {
  db = req.result;
  db.transaction("vault").objectStore("vault").get(1).onsuccess = (e) => {
    blob = e.target.result;
    start();
  };
};
const mask = (x) =>
  esc(x.name) + "<br><small>010 •••• " + x.phone.slice(-4) + "</small>";

const searchField =
  '<div class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input type=search id=search aria-label="수강생 검색" placeholder="이름 또는 전화번호 검색"></div>';
const addButton = '<button id=add aria-label="수강생 등록">＋ 등록</button>';
function bindSearch() {
  $("#search").oninput = (e) => {
    const q = e.target.value.trim().replace(/[ -]/g, "");
    let found = 0;
    data.students.forEach((x, i) => {
      const show =
        x.name.replaceAll(" ", "").includes(q) || x.phone.includes(q);
      $("#student" + i).hidden = !show;
      if (show) found++;
    });
    $("#empty").hidden = !!found;
  };
}
const empty = "<p id=empty hidden>검색 결과가 없어요.</p>";
function people() {
  page(
    "<div class=row><h1>수강생 " +
      data.students.length +
      "명</h1>" +
      addButton +
      "</div>" +
      searchField +
      data.students
        .map(
          (x, i) =>
            "<div id=student" +
            i +
            '><button class="person row" id=e' +
            i +
            "><span>" +
            mask(x) +
            '</span><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button></div>',
        )
        .join("") +
      empty,
    1,
  );
  bindSearch();
  act("#add", () => edit());
  data.students.forEach((_, i) => act("#e" + i, () => edit(i)));
}
function edit(i = -1, back = people) {
  const x = data.students[i];
  page(
    "<h1>수강생 " +
      (x ? "수정" : "등록") +
      '</h1><label>문자에 쓸 이름<input maxlength=30 id=name value="' +
      esc(x?.name || "") +
      '"></label><label>휴대폰 번호<input type=tel id=phone placeholder="010-0000-0000" value="' +
      (x?.phone || "") +
      '"></label><div class=actions><button id=cancel>취소</button><button class=primary id=save>저장하기</button></div>' +
      (x ? "<button id=wipe>수강생 삭제</button>" : ""),
    1,
  );
  const phone = $("#phone");
  phone.oninput = () => {
    const n = phone.value.replace(/[ -]/g, "");
    if (/^\d{0,11}$/.test(n))
      phone.value = [n.slice(0, 3), n.slice(3, 7), n.slice(7)]
        .filter(Boolean)
        .join("-");
  };
  phone.oninput();
  act("#cancel", back);
  async function update(item) {
    const students = data.students.slice();
    if (x) students.splice(i, 1, ...(item ? [item] : []));
    else students.push(item);
    await save({ ...data, students });
    if (x) delete draft[x.phone];
    back();
  }
  act("#save", () =>
    update({
      name: $("#name").value.trim(),
      phone: $("#phone").value.replace(/[ -]/g, ""),
    }),
  );
  if (x) act("#wipe", () => confirm("이 수강생을 삭제할까요?") && update());
}
function settings() {
  page(
    "<h1>설정</h1><h2>주물 공장 계좌</h2>" +
      ["은행명", "계좌번호", "예금주"]
        .map((v, i) => {
          const k = ["bank", "account", "owner"][i];
          return (
            "<label>" +
            v +
            "<input id=" +
            k +
            ' value="' +
            esc(data[k]) +
            '"></label>'
          );
        })
        .join("") +
      "<label>문자 양식 · {이름}과 {금액} 사용<textarea id=template>" +
      esc(data.template) +
      "</textarea></label><small>계좌를 포함하면 본문 아래에 자동으로 붙어요.</small><button class=primary id=save>저장하기</button><h2>기기 데이터</h2><p>사이트 데이터를 지우거나 기기를 바꾸기 전에 저장 후 백업하세요. 입력 중인 금액은 제외돼요.</p><button id=download>암호화 백업 저장</button>" +
      restoreUI,
    2,
  );
  act("#save", async () => {
    const d = { ...data };
    for (const k of ["bank", "account", "owner", "template"])
      d[k] = $("#" + k).value.trim();
    await save(d);
    home();
  });
  act("#download", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([blob], { type: "application/json" }),
    );
    a.download = "1f-backup.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  });
  restore();
}
function selected() {
  return data.students.filter((x) => draft[x.phone]);
}

function home() {
  page(
    '<h1>이번 주 주물비</h1><div class="row summary"><span id=count></span><strong id=sum></strong></div><p class=hint>금액을 입력한 분에게만 보내요.<br>잠그거나 새로고침하면 입력한 금액이 지워져요.</p><div class=row>' +
      searchField +
      addButton +
      "</div>" +
      data.students
        .map(
          (x, i) =>
            "<article class=row id=student" +
            i +
            "><div>" +
            mask(x) +
            '</div><div class=price><input aria-label="' +
            esc(x.name) +
            ' 주물비" inputmode=numeric placeholder="0" id=a' +
            i +
            ' value="' +
            (draft[x.phone] ? money(draft[x.phone]) : "") +
            '">원</div></article>',
        )
        .join("") +
      empty +
      (!data.students.length
        ? "<p class=hint>＋ 등록을 눌러 첫 수강생을 추가하세요.</p>"
        : "") +
      "<footer><label class=row>주물 공장 계좌 포함<input id=include type=checkbox role=switch " +
      (include ? "checked" : "") +
      "></label><button class=primary id=review></button></footer>",
    0,
  );
  act("#add", () => edit(-1, home));
  function total() {
    const rows = selected();
    $("#count").textContent = "발송 대상 " + rows.length + "명";
    $("#sum").textContent =
      money(rows.reduce((a, x) => a + Number(draft[x.phone]), 0)) + "원";
    $("#review").textContent = "문자 미리보기 · " + rows.length + "명";
    $("#review").disabled = !rows.length;
  }
  data.students.forEach((x, i) => {
    const el = $("#a" + i);
    el.oninput = () => {
      const v = el.value.replaceAll(",", "");
      if (!/^\d{0,9}$/.test(v)) {
        el.value = draft[x.phone] ? money(draft[x.phone]) : "";
        statusBox.textContent = "9자리 이내 숫자만 입력해 주세요.";
        return;
      }
      statusBox.textContent = "";
      draft[x.phone] = v;
      el.value = v ? money(v) : "";
      total();
    };
  });
  bindSearch();
  $("#include").onchange = (e) => (include = e.target.checked);
  total();
  act("#review", review);
}
function review() {
  const { bank, account, owner, template } = data;
  if (include && (!bank || !owner || !/^\d[\d -]*\d$/.test(account)))
    throw Error("설정에서 은행명, 계좌번호, 예금주를 확인해 주세요.");
  const rows = selected();
  if (rows.some((x) => !Number(draft[x.phone])))
    throw Error("0원 항목을 비우거나 금액을 수정해 주세요.");
  const body = !include && template === blank.template
    ? template.replace("아래 계좌로 ", "")
    : template;
  const recipients = rows.map(({ phone, name }) => ({
    phone,
    message:
      body.replace(/\{이름\}|\{금액\}/g, (t) =>
        t === "{이름}" ? name : money(draft[phone]),
      ) + (include ? "\n\n" + bank + " " + account + "\n" + owner : ""),
  }));
  page(
    '<div class="row preview"><button id=back>‹ 뒤로</button><h1>문자 미리보기</h1></div><div class="row summary"><span>발송 대상 ' +
      rows.length +
      "명</span><strong>" +
      money(rows.reduce((s, x) => s + Number(draft[x.phone]), 0)) +
      "원</strong></div>" +
      recipients
        .map(
          (x, i) =>
            "<section class=card><div class=row><div>" +
            mask(rows[i]) +
            "</div><em>" +
            money(draft[x.phone]) +
            "원</em></div><pre>" +
            esc(x.message) +
            "</pre></section>",
        )
        .join("") +
      "<footer><small id=notice>번호와 본문이 복사돼요. 단축어가 열리면 바로 발송될 수 있어요.</small><button id=copy class=primary>전체 문자 발송하기</button></footer><details><summary>단축어 설정 방법</summary><p>단축어 이름을 1FStudio로 지정하세요. 단축어 입력에서 사전을 가져오고 recipients 값을 각 항목 반복으로 처리하세요. 반복 항목에서 phone과 message 값을 각각 가져와 메시지 수신자와 본문으로 지정하세요. 반복 전에 전체 입력을 확인하고 승인한 경우만 진행하세요.</p></details>",
  );
  act("#back", home);
  $("#copy").textContent = "문자 " + recipients.length + "건 발송하기";
  act("#copy", async () => {
    const button = $("#copy");
    button.disabled = true;
    try {
      await navigator.clipboard.writeText(JSON.stringify({ recipients }));
    } catch {
      button.disabled = false;
      throw Error("복사하지 못했어요. 클립보드 권한을 확인하고 다시 시도하세요.");
    }
    const url = "shortcuts://run-shortcut?name=1FStudio&input=clipboard";
    draft = {};
    include = false;
    page('<h1>단축어 실행 요청</h1><p>메시지 앱에서 발송 여부를 확인하세요. 다시 실행하면 같은 문자가 전송될 수 있어요.</p><button class=primary id=done>새 안내 시작</button><details><summary>단축어가 열리지 않았나요?</summary><p>발송되지 않았고 다른 내용을 복사하지 않았을 때만 열어 주세요.</p><a id=run class=primary href="'+url+'">단축어 직접 열기</a></details>');
    act("#done", home);
    const retry = $("#run");
    retry.onclick = (event) => {
      if (!confirm("아직 발송되지 않았고 클립보드가 그대로인가요? 확인하면 실제 문자가 전송될 수 있어요.")) {
        event.preventDefault();
        return;
      }
      retry.hidden = true;
      retry.onclick = () => false;
    };
    try {
      launchShortcut(url);
    } catch {
      retry.closest("details").open = true;
    }
  });
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    statusBox.textContent = "오프라인 사용 준비에 실패했어요. 온라인에서는 계속 사용할 수 있어요.";
  });
}
function launchShortcut(url) { window.location.assign(url); }
