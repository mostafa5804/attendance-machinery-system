import assert from "node:assert/strict";

const BASE = process.env.E2E_BASE_URL || "http://127.0.0.1:3010";

class CookieClient {
  private cookie = "";

  async req(path: string, init: RequestInit = {}) {
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.cookie) headers.Cookie = this.cookie;
    const res = await fetch(`${BASE}${path}`, { ...init, headers, redirect: "manual" });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const pair = setCookie.split(";")[0];
      if (pair.startsWith("karkard_session=")) {
        this.cookie = pair;
      }
    }
    return res;
  }

  async login(username: string, password = "123456") {
    const res = await this.req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(res.status, 200, `Login failed for ${username}`);
    return res.json();
  }
}

async function main() {
  console.log("=== Running E2E Verification on", BASE, "===");

  // 1. Health & pure separation check
  const hRes = await fetch(`${BASE}/api/health`);
  assert.equal(hRes.status, 200, "/api/health must return 200");
  const health = await hRes.json();
  console.log("Health:", health);
  assert.equal(health.workers, 76, "Expected exactly 76 workers");
  assert.equal(health.machines, 51, "Expected exactly 51 machines");
  assert.equal(health.rentedMachines, 30, "Expected exactly 30 rented machines");
  assert.equal(health.companyMachines, 21, "Expected exactly 21 company machines");
  assert.equal(health.units, 9, "Expected exactly 9 units");

  // 2. Unauthenticated bootstrap must return 401
  const unauthRes = await fetch(`${BASE}/api/bootstrap`);
  assert.equal(unauthRes.status, 401, "Unauthenticated /api/bootstrap must be 401");

  // 3. Zero external CDN/font URLs on /login
  const loginHtmlRes = await fetch(`${BASE}/login`);
  assert.equal(loginHtmlRes.status, 200, "/login must return 200");
  const loginHtml = await loginHtmlRes.text();
  assert.ok(!loginHtml.includes("fonts.googleapis.com"), "No Google Fonts CDN allowed");
  assert.ok(!loginHtml.includes("cdnjs.cloudflare.com"), "No external CDN allowed");
  assert.ok(loginHtml.includes("/fonts/vazirmatn.css"), "Must load local Vazirmatn CSS");

  // 4. Supervisor RBAC & Anti-Duplicate Guard test
  const sup = new CookieClient();
  await sup.login("sup_exec");
  const supBootRes = await sup.req("/api/bootstrap");
  assert.equal(supBootRes.status, 200);
  const supBoot = await supBootRes.json();
  assert.equal(supBoot.user.role, "SUPERVISOR");
  assert.equal(supBoot.user.unitId, "u_exec");
  const todayKey = supBoot.liveDays[0].key;
  // Supervisor cannot edit another unit
  const forbidUnit = await sup.req("/api/attendance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      unitId: "u_support",
      dateKey: todayKey,
      records: [{ workerId: "w_1", status: "present", baseHours: 10, overtime: 0 }],
    }),
  });
  assert.equal(forbidUnit.status, 403, "Supervisor must get 403 on other unit");
  // Supervisor cannot change settings
  const forbidSet = await sup.req("/api/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ standardShiftHours: 8 }),
  });
  assert.equal(forbidSet.status, 403, "Supervisor must get 403 on settings");

  // Save attendance for own unit worker
  const ownWorker = supBoot.workers.find((w: { unitId: string; status: string }) => w.unitId === "u_exec" && w.status === "active");
  assert.ok(ownWorker, "Must have at least one active worker in u_exec");
  const saveOk = await sup.req("/api/attendance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      unitId: "u_exec",
      dateKey: todayKey,
      records: [{ workerId: ownWorker.id, status: "present", baseHours: 10, overtime: 2, note: "تست خودکار" }],
    }),
  });
  assert.equal(saveOk.status, 200, "Supervisor must save own unit attendance");

  // Submit day
  const subOk = await sup.req("/api/attendance/submit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ unitId: "u_exec", dateKey: todayKey, totalHours: 12 }),
  });
  assert.equal(subOk.status, 200, "Supervisor must submit day");

  // Anti-Duplicate Guard test: add a worker from u_support as guest in u_exec, then try adding same worker to u_technical as manager -> must return 409!
  const guestCandidate = supBoot.allWorkersLite.find((w: { unitId: string; status: string }) => w.unitId === "u_support" && w.status === "active");
  assert.ok(guestCandidate);
  const gAdd = await sup.req("/api/guests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dateKey: todayKey, kind: "worker", itemId: guestCandidate.id, toUnitId: "u_exec" }),
  });
  assert.equal(gAdd.status, 200, "Adding guest worker must succeed");

  // Duplicate attempt from another unit as manager must return 409
  const mgr = new CookieClient();
  await mgr.login("manager");
  const gDup = await mgr.req("/api/guests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dateKey: todayKey, kind: "worker", itemId: guestCandidate.id, toUnitId: "u_technical" }),
  });
  assert.equal(gDup.status, 409, "Anti-Duplicate Guard must reject duplicate guest with 409");

  // Clean up guest
  const gDel = await sup.req(`/api/guests?dateKey=${todayKey}&kind=worker&itemId=${guestCandidate.id}`, { method: "DELETE" });
  assert.equal(gDel.status, 200);

  // 5. HR Read-Only RBAC & Exports test
  const hr = new CookieClient();
  await hr.login("hr");
  const hrBootRes = await hr.req("/api/bootstrap?viewMonth=1405-07");
  assert.equal(hrBootRes.status, 200);
  const hrBoot = await hrBootRes.json();
  assert.equal(hrBoot.workers.length, 76, "HR must see all 76 human workers");
  assert.equal(hrBoot.machines.length, 51, "HR must see all 51 machines");

  // HR must get 403 on mutations
  const hrMut = await hr.req("/api/workers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ firstName: "تست", lastName: "تست", code: "99999", role: "تست", unitId: "u_exec" }),
  });
  assert.equal(hrMut.status, 403, "HR must get 403 on worker creation");
  const hrAtt = await hr.req("/api/attendance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ unitId: "u_exec", dateKey: todayKey, records: [{ workerId: ownWorker.id, status: "absent" }] }),
  });
  assert.equal(hrAtt.status, 403, "HR must get 403 on attendance edits");

  // HR exports (CSV + XLSX)
  const expP = await hr.req("/api/export/personnel?monthKey=1405-07&format=csv");
  assert.equal(expP.status, 200);
  assert.ok((expP.headers.get("content-type") || "").includes("text/csv"));
  const expPx = await hr.req("/api/export/personnel?monthKey=1405-07&format=xlsx");
  assert.equal(expPx.status, 200);
  assert.ok((expPx.headers.get("content-type") || "").includes("spreadsheetml"));
  const expM = await hr.req("/api/export/machinery?monthKey=1405-08&category=LIGHT&format=xlsx");
  assert.equal(expM.status, 200);
  const expMH = await hr.req("/api/export/machinery?monthKey=1405-08&category=HEAVY&format=csv");
  assert.equal(expMH.status, 200);

  // Trends & Lifetime profiles
  const trRes = await hr.req("/api/trends");
  assert.equal(trRes.status, 200);
  const trData = await trRes.json();
  assert.equal(trData.rows.length, 10, "Trends must cover 10 imported months");

  const wlRes = await hr.req(`/api/workers/${ownWorker.id}/lifetime`);
  assert.equal(wlRes.status, 200);

  // 6. Manager checks: mismatches, holidays CRUD, backup
  const mgrBootRes = await mgr.req("/api/bootstrap?viewMonth=1405-07");
  assert.equal(mgrBootRes.status, 200);
  const mgrBoot = await mgrBootRes.json();
  const mismatchNames = mgrBoot.mismatches.map((m: { sourceName: string }) => m.sourceName);
  console.log("Mismatches:", mismatchNames);
  assert.ok(mismatchNames.includes("باوی جمال"), "Must report باوی جمال mismatch");
  assert.ok(mismatchNames.includes("پور سلمان کرامت"), "Must report پور سلمان کرامت mismatch");
  assert.ok(mismatchNames.includes("هادی خدائی"), "Must report هادی خدائی mismatch");

  // Verify no machine rows leaked into workers
  const leaked = mgrBoot.workers.filter((w: { empType: string }) => !["پرسنل", "نظارت", "مشاور", "کرمان"].includes(w.empType));
  assert.equal(leaked.length, 0, "Zero machine/rented rows allowed in Worker table");

  // Custom holiday add + delete
  const holAdd = await mgr.req("/api/holidays", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ monthKey: "1406-02", jDay: 15, title: "تعطیلی تست" }),
  });
  assert.equal(holAdd.status, 200);
  const holDel = await mgr.req("/api/holidays?monthKey=1406-02&jDay=15", { method: "DELETE" });
  assert.equal(holDel.status, 200);

  // Backup endpoint
  const bkp = await mgr.req("/api/backup");
  assert.equal(bkp.status, 200);
  const bkpJson = await bkp.json();
  assert.equal(bkpJson.workers.length, 76);
  assert.equal(bkpJson.machines.length, 51);

  console.log("✅ ALL E2E CHECKS PASSED SUCCESSFULLY!");
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
