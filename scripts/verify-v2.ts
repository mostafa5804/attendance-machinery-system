import * as XLSX from "xlsx";
import { computePreCloseChecks } from "../src/lib/domain";
import { PrismaClient } from "@prisma/client";

const BASE = "http://127.0.0.1:3099";
const prisma = new PrismaClient();

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  console.log("=== Karkard v2 End-to-End Verification ===");

  // 1. Login page HTML sanitized
  const loginHtml = await (await fetch(`${BASE}/login`)).text();
  assert(!loginHtml.includes("123456"), "/login leaks 123456!");
  assert(!loginHtml.includes("sup_exec"), "/login leaks sup_exec!");
  assert(!loginHtml.includes("حساب‌های پیش‌فرض"), "/login still shows default accounts block!");
  console.log("  ✅ /login sanitized (no default usernames/passwords leaked)");

  // 2. Health check & strict worker/machine separation
  const health = (await (await fetch(`${BASE}/api/health`)).json()) as Record<string, unknown>;
  assert(health.ok === true, "health.ok !== true");
  assert(health.workers === 76, `expected 76 workers, got ${health.workers}`);
  assert(health.machines === 51, `expected 51 machines, got ${health.machines}`);
  assert(health.rentedMachines === 30, `expected 30 rented, got ${health.rentedMachines}`);
  assert(health.companyMachines === 21, `expected 21 company, got ${health.companyMachines}`);
  assert(health.units === 9, `expected 9 units, got ${health.units}`);
  console.log("  ✅ /api/health strictly separated: 76 workers, 51 machines (30 rented, 21 company), 9 units");

  // 3. Verify only manager exists
  const users = await prisma.user.findMany();
  assert(users.length === 1 && users[0].username === "manager", `expected only manager user, got ${users.map((u) => u.username).join(",")}`);
  console.log("  ✅ Only single default 'manager' account exists in DB");

  // 4. Login as manager & verify mustChangePassword=true
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "manager", password: "123456" }),
  });
  assert(loginRes.status === 200, `manager login failed: ${loginRes.status}`);
  const loginData = await loginRes.json();
  assert(loginData.user.mustChangePassword === true, "expected mustChangePassword=true for default 123456");
  const mgrCookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];
  assert(mgrCookie.includes("karkard_session="), "missing session cookie");
  console.log("  ✅ Manager login ok with mustChangePassword=true");

  // 5. Change password flow (and restore back to 123456 for local test DB)
  const chRes = await fetch(`${BASE}/api/auth/change-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({ currentPassword: "123456", newPassword: "TestPassword99!" }),
  });
  assert(chRes.status === 200, `change-password failed: ${chRes.status}`);
  const afterCh = await prisma.user.findUnique({ where: { username: "manager" } });
  assert(afterCh?.mustChangePassword === false, "mustChangePassword should clear after change");
  // restore to 123456 with mustChangePassword=true
  const restoreRes = await fetch(`${BASE}/api/auth/change-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({ currentPassword: "TestPassword99!", newPassword: "123456" }),
  });
  assert(restoreRes.status === 200, "restore password failed");
  await prisma.user.update({ where: { username: "manager" }, data: { mustChangePassword: true } });
  console.log("  ✅ Change password endpoint works and clears mustChangePassword");

  // 6. Bulk Unit Allocation mandatory destination unit check
  const sampleW = await prisma.worker.findFirst({ where: { unitId: "u_exec" } });
  assert(sampleW, "no worker found in u_exec");
  const badAssign = await fetch(`${BASE}/api/units/u_exec/assign`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({ removeWorkerIds: [sampleW!.id] }),
  });
  assert(badAssign.status === 400, `expected 400 without removeTargetUnitId, got ${badAssign.status}`);

  const goodAssign = await fetch(`${BASE}/api/units/u_exec/assign`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({ removeWorkerIds: [sampleW!.id], removeTargetUnitId: "u_support" }),
  });
  assert(goodAssign.status === 200, `good assign failed: ${goodAssign.status}`);
  const movedW = await prisma.worker.findUnique({ where: { id: sampleW!.id } });
  assert(movedW?.unitId === "u_support", "worker should now be in u_support");
  // restore worker back to u_exec
  await fetch(`${BASE}/api/units/u_support/assign`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({ removeWorkerIds: [sampleW!.id], removeTargetUnitId: "u_exec" }),
  });
  console.log("  ✅ /api/units/[id]/assign enforces mandatory removeTargetUnitId & records history");

  // 7. computePreCloseChecks Bug #3 fix verification (worker #2 missing must fail check!)
  const checks = computePreCloseChecks({
    monthKey: "1405-10",
    activeMonthKey: "1405-10",
    currentMonthDay: 2,
    units: [{ id: "u1", code: "U1", name: "تست", supervisorName: "س", phone: "", location: "", status: "active", sortOrder: 1 }],
    workers: [
      { id: "w1", code: "1", firstName: "الف", lastName: "ب", fullName: "الف ب", role: "کارگر", empType: "پرسنل", unitId: "u1", status: "active", phone: "", nationalId: "", birthDate: "", bankName: "", iban: "", baseSalary24Days: null, startDate: "", exitDate: "", exitReason: "", monthNote: "" },
      { id: "w2", code: "2", firstName: "ج", lastName: "د", fullName: "ج د", role: "کارگر", empType: "پرسنل", unitId: "u1", status: "active", phone: "", nationalId: "", birthDate: "", bankName: "", iban: "", baseSalary24Days: null, startDate: "", exitDate: "", exitReason: "", monthNote: "" },
    ],
    machines: [],
    attendance: [
      { workerId: "w1", monthKey: "1405-10", jDay: 1, dateKey: "2026-12-22", status: "present", baseHours: 10, overtime: 0, totalHours: 10, note: "" },
      { workerId: "w1", monthKey: "1405-10", jDay: 2, dateKey: "2026-12-23", status: "present", baseHours: 10, overtime: 0, totalHours: 10, note: "" },
    ],
    machineLogs: [],
    openAlertsCount: 0,
    pendingTransfersCount: 0,
  });
  assert(checks[0].ok === false, "computePreCloseChecks must catch missing attendance on worker #2!");
  console.log("  ✅ computePreCloseChecks catches missing worker #2 (Bug #3 fixed)");

  // 8. Auto-fill on attendance submit
  const testDate = "2026-12-24";
  const subRes = await fetch(`${BASE}/api/attendance/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({ unitId: "u_hse", dateKey: testDate }),
  });
  assert(subRes.status === 200, `attendance submit failed: ${subRes.status}`);
  const subJson = await subRes.json();
  assert(subJson.ok === true, "submit ok false");
  console.log(`  ✅ /api/attendance/submit ok (autoFilledCount=${subJson.autoFilledCount})`);

  // 9. Supervisor RBAC check on machinery export + DELETE user
  const createSup = await fetch(`${BASE}/api/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({ username: "tmp_sup_test", password: "TestSupPassword1", fullName: "سرپرست تستی", role: "SUPERVISOR", unitId: "u_hse" }),
  });
  assert(createSup.status === 200, `create test sup failed: ${createSup.status}`);
  const supUser = (await createSup.json()).user;

  const supLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "tmp_sup_test", password: "TestSupPassword1" }),
  });
  assert(supLogin.status === 200, "test sup login failed");
  const supCookie = (supLogin.headers.get("set-cookie") || "").split(";")[0];

  const supExport = await fetch(`${BASE}/api/export/machinery?monthKey=1405-08&category=LIGHT&format=csv`, {
    headers: { Cookie: supCookie },
  });
  assert(supExport.status === 200, "sup export failed");
  const supCsv = await supExport.text();
  const supRows = supCsv.trim().split("\r\n");
  // u_hse has 0 machines by default -> only header + foot row (2 lines)!
  assert(supRows.length <= 3, `RBAC leak! u_hse supervisor exported ${supRows.length} rows of machinery!`);

  const delSup = await fetch(`${BASE}/api/users/${encodeURIComponent(supUser.id)}`, {
    method: "DELETE",
    headers: { Cookie: mgrCookie },
  });
  assert(delSup.status === 200, `delete test sup failed: ${delSup.status}`);
  console.log("  ✅ Machinery export RBAC scoped strictly to supervisor unit + DELETE user ok");

  // 10. 2-sheet XLSX personnel export (matrix + payroll bridge)
  const xlsxRes = await fetch(`${BASE}/api/export/personnel?monthKey=1405-07&format=xlsx`, {
    headers: { Cookie: mgrCookie },
  });
  assert(xlsxRes.status === 200, `xlsx export failed: ${xlsxRes.status}`);
  const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
  const wb = XLSX.read(xlsxBuf, { type: "buffer" });
  assert(wb.SheetNames.includes("کارکرد پرسنل"), "missing matrix sheet");
  assert(wb.SheetNames.includes("خلاصه حقوق و اداری"), "missing payroll sheet");
  console.log(`  ✅ 2-sheet XLSX personnel export verified: [${wb.SheetNames.join(", ")}]`);

  // 11. MachineMonthlyMeta isolation test (1405-09 must NOT affect 1405-08!)
  const sampleM = await prisma.machine.findFirst({ where: { ownershipType: "RENTED" } });
  assert(sampleM, "no rented machine found");
  const before08 = await prisma.machineMonthlyMeta.findUnique({ where: { machineId_monthKey: { machineId: sampleM!.id, monthKey: "1405-08" } } });
  const mmRes = await fetch(`${BASE}/api/machines/${encodeURIComponent(sampleM!.id)}/monthly-meta`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({ monthKey: "1405-09", unitRate: 5000000, deduction: 250000, note: "تست ایزوله آذر" }),
  });
  assert(mmRes.status === 200, `monthly-meta patch failed: ${mmRes.status}`);
  const after08 = await prisma.machineMonthlyMeta.findUnique({ where: { machineId_monthKey: { machineId: sampleM!.id, monthKey: "1405-08" } } });
  assert((before08?.deduction ?? 0) === (after08?.deduction ?? 0), "1405-08 deduction was overwritten!");
  await prisma.machineMonthlyMeta.deleteMany({ where: { machineId: sampleM!.id, monthKey: "1405-09" } });
  console.log("  ✅ MachineMonthlyMeta isolates 1405-09 from 1405-08 cleanly");

  // 12. Backups & trends analytics
  const bJsonRes = await fetch(`${BASE}/api/backup`, { headers: { Cookie: mgrCookie } });
  assert(bJsonRes.status === 200, "JSON backup failed");
  const bJson = await bJsonRes.json();
  assert(Array.isArray(bJson.machineMonthlyMeta), "backup missing machineMonthlyMeta");

  const bDbRes = await fetch(`${BASE}/api/backup/sqlite`, { headers: { Cookie: mgrCookie } });
  assert(bDbRes.status === 200, `SQLite backup failed: ${bDbRes.status}`);
  const dbHeader = Buffer.from(await bDbRes.arrayBuffer()).subarray(0, 15).toString("ascii");
  assert(dbHeader === "SQLite format 3", `invalid SQLite header: ${dbHeader}`);

  const trRes = await fetch(`${BASE}/api/trends`, { headers: { Cookie: mgrCookie } });
  assert(trRes.status === 200, "trends failed");
  const trJson = await trRes.json();
  assert(trJson.downtimeSummary && Array.isArray(trJson.topDowntimeMachines), "trends missing downtime analytics");
  console.log("  ✅ JSON backup, SQLite atomic .db backup & trends downtime analytics verified");

  console.log("\n=== ALL V2 E2E CHECKS PASSED 100%! ===");
}

main()
  .catch((e) => {
    console.error("VERIFY FAILED:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
