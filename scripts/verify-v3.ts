import * as XLSX from "xlsx";
import { PrismaClient } from "@prisma/client";

const BASE = "http://127.0.0.1:3099";
const prisma = new PrismaClient();

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function login(username: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert(res.status === 200, `login failed for ${username}: ${res.status}`);
  return (res.headers.get("set-cookie") || "").split(";")[0];
}

async function main() {
  console.log("=== Karkard v3 Privacy, RBAC, Zero-Lock & Official Report Verification ===");

  const mgrCookie = await login("manager", "123456");

  // Create temp supervisor (u_exec) & temp ADMIN_HR users
  const sRes = await fetch(`${BASE}/api/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({
      username: "tmp_v3_sup",
      password: "V3TestPassword!",
      fullName: "سرپرست تست حریم",
      role: "SUPERVISOR",
      unitId: "u_exec",
    }),
  });
  assert(sRes.status === 200, "create tmp_v3_sup failed");
  const supId = (await sRes.json()).user.id as string;

  const hRes = await fetch(`${BASE}/api/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: mgrCookie },
    body: JSON.stringify({
      username: "tmp_v3_hr",
      password: "V3TestPassword!",
      fullName: "اداری تست ایزوله",
      role: "ADMIN_HR",
      unitId: null,
    }),
  });
  assert(hRes.status === 200, "create tmp_v3_hr failed");
  const hrId = (await hRes.json()).user.id as string;

  try {
    const supCookie = await login("tmp_v3_sup", "V3TestPassword!");
    const hrCookie = await login("tmp_v3_hr", "V3TestPassword!");

    // ===== 1. SUPERVISOR STRICT PRIVACY =====
    const supBoot = await (await fetch(`${BASE}/api/bootstrap?viewMonth=1405-07`, { headers: { Cookie: supCookie } })).json();
    assert(supBoot.workers.length > 0, "supervisor should see unit workers");
    for (const w of supBoot.workers) {
      assert(!w.iban && !w.bankName && !w.nationalId && !w.birthDate && !w.phone, `SUPERVISOR PII leak on ${w.fullName}!`);
      assert(w.baseSalary24Days === null, `SUPERVISOR salary leak on ${w.fullName}!`);
    }
    for (const m of supBoot.machines) {
      assert(m.unitRate === 0 && m.deduction === 0, `SUPERVISOR machine financial leak on ${m.code}!`);
    }
    assert(supBoot.machineMonthlyMeta.length === 0, "SUPERVISOR must not receive machineMonthlyMeta!");
    assert(supBoot.workerMonthlyPayrolls.length === 0, "SUPERVISOR must not receive workerMonthlyPayrolls!");

    const sampleWId = supBoot.workers[0].id as string;
    const wLife = await (await fetch(`${BASE}/api/workers/${encodeURIComponent(sampleWId)}/lifetime`, { headers: { Cookie: supCookie } })).json();
    assert(wLife.worker.baseSalary24Days === null && !wLife.worker.iban, "SUPERVISOR worker lifetime PII/salary leak!");

    const mordadSup = await fetch(`${BASE}/api/export/official?format=mordad&monthKey=1405-07`, { headers: { Cookie: supCookie } });
    assert(mordadSup.status === 403, `SUPERVISOR must get 403 on mordad payroll, got ${mordadSup.status}`);
    const payCsvSup = await fetch(`${BASE}/api/export/personnel?monthKey=1405-07&format=csv&sheet=payroll`, { headers: { Cookie: supCookie } });
    assert(payCsvSup.status === 403, `SUPERVISOR must get 403 on sheet=payroll, got ${payCsvSup.status}`);
    const payAdjSup = await fetch(`${BASE}/api/payroll/monthly`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: supCookie },
      body: JSON.stringify({ workerId: sampleWId, monthKey: "1405-07", advanceDeduction: 100 }),
    });
    assert(payAdjSup.status === 403, `SUPERVISOR must get 403 on payroll adjust, got ${payAdjSup.status}`);

    const supXlsx = await fetch(`${BASE}/api/export/personnel?monthKey=1405-07&format=xlsx`, { headers: { Cookie: supCookie } });
    const supWb = XLSX.read(Buffer.from(await supXlsx.arrayBuffer()), { type: "buffer" });
    assert(!supWb.SheetNames.includes("خلاصه حقوق و اداری"), "SUPERVISOR XLSX must NOT include payroll sheet!");

    const supMachCsv = await (await fetch(`${BASE}/api/export/machinery?monthKey=1405-08&category=LIGHT&format=csv`, { headers: { Cookie: supCookie } })).text();
    assert(!supMachCsv.includes("قابل پرداخت") && !supMachCsv.includes("کسورات"), "SUPERVISOR machinery CSV leaked financial columns!");

    const supMehr = await fetch(`${BASE}/api/export/official?format=mehr&monthKey=1405-07`, { headers: { Cookie: supCookie } });
    assert(supMehr.status === 200, "SUPERVISOR mehr export failed");
    const mehrWb = XLSX.read(Buffer.from(await supMehr.arrayBuffer()), { type: "buffer" });
    const mehrWs = mehrWb.Sheets[mehrWb.SheetNames[0]];
    assert(String(mehrWs["AG4"]?.f || "").startsWith("SUM("), `Mehr formula missing in AG4: ${JSON.stringify(mehrWs["AG4"])}`);
    console.log("  ✅ SUPERVISOR strict privacy verified (zero PII/salary/rate leaks, 403 on payroll, Mehr formula ok)");

    // ===== 2. ADMIN_HR STRICT MACHINERY ISOLATION =====
    const hrBoot = await (await fetch(`${BASE}/api/bootstrap?viewMonth=1405-07`, { headers: { Cookie: hrCookie } })).json();
    assert(hrBoot.machines.length === 0, "ADMIN_HR must receive 0 machines!");
    assert(hrBoot.allMachinesLite.length === 0, "ADMIN_HR must receive 0 allMachinesLite!");
    assert(hrBoot.machineLogs.length === 0, "ADMIN_HR must receive 0 machineLogs!");
    assert(hrBoot.meta.machinesCount === 0, "ADMIN_HR meta.machinesCount must be 0!");

    const hrMachExp = await fetch(`${BASE}/api/export/machinery?monthKey=1405-08&category=LIGHT`, { headers: { Cookie: hrCookie } });
    assert(hrMachExp.status === 403, `ADMIN_HR must get 403 on machinery export, got ${hrMachExp.status}`);
    const hrMachCreate = await fetch(`${BASE}/api/machines`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: hrCookie },
      body: JSON.stringify({ category: "LIGHT", ownershipType: "RENTED", type: "X", code: "X1", unitId: "u_exec" }),
    });
    assert(hrMachCreate.status === 403, `ADMIN_HR must get 403 on POST /api/machines, got ${hrMachCreate.status}`);
    const hrTrends = await (await fetch(`${BASE}/api/trends`, { headers: { Cookie: hrCookie } })).json();
    assert(hrTrends.isHrOnly === true && hrTrends.downtimeSummary === null, "ADMIN_HR trends must exclude machinery!");

    const hrMordad = await fetch(`${BASE}/api/export/official?format=mordad&monthKey=1405-07`, { headers: { Cookie: hrCookie } });
    assert(hrMordad.status === 200, "ADMIN_HR mordad export failed");
    const morWb = XLSX.read(Buffer.from(await hrMordad.arrayBuffer()), { type: "buffer" });
    const morWs = morWb.Sheets[morWb.SheetNames[0]];
    assert(String(morWs["G6"]?.f || "") === "E6+F6", `Mordad G6 formula mismatch: ${JSON.stringify(morWs["G6"])}`);
    assert(String(morWs["O6"]?.f || "").startsWith("MAX(0,ROUND("), `Mordad O6 net payroll formula missing: ${JSON.stringify(morWs["O6"])}`);
    console.log("  ✅ ADMIN_HR strict machinery isolation verified (403 everywhere + Mordad formula XLSX ok)");

    // ===== 3. MANAGER ZERO LOCKS + TIMED UNLOCK REQUEST WORKFLOW =====
    // Temporarily lock month 1405-10
    await fetch(`${BASE}/api/months/1405-10/lock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: mgrCookie },
      body: JSON.stringify({ locked: true, reason: "تست قفل موقت" }),
    });

    const supLockedRes = await fetch(`${BASE}/api/attendance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: supCookie },
      body: JSON.stringify({ unitId: "u_exec", dateKey: "2026-12-24", records: [{ workerId: sampleWId, status: "present", overtime: 1 }] }),
    });
    assert(supLockedRes.status === 423, `SUPERVISOR must get 423 on locked month, got ${supLockedRes.status}`);

    const mgrLockedRes = await fetch(`${BASE}/api/attendance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: mgrCookie },
      body: JSON.stringify({ unitId: "u_exec", dateKey: "2026-12-24", records: [{ workerId: sampleWId, status: "present", overtime: 1 }] }),
    });
    assert(mgrLockedRes.status === 200, `MANAGER must have ZERO LOCKS (expected 200, got ${mgrLockedRes.status})`);

    // Supervisor sends timed_unlock request
    const reqRes = await fetch(`${BASE}/api/unlock-requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: supCookie },
      body: JSON.stringify({
        unitId: "u_exec",
        dateKey: "2026-12-24",
        scope: "attendance",
        targetAudience: "hr_notify",
        requestMode: "timed_unlock",
        requestedMinutes: 240,
        reason: "تست فرجه ۴ ساعته",
      }),
    });
    assert(reqRes.status === 200, "create unlock request failed");
    const reqId = (await reqRes.json()).request.id as string;

    // HR can SEE it (GET 200) but CANNOT approve it (PATCH 403 per Decision A2!)
    const hrReqs = await (await fetch(`${BASE}/api/unlock-requests`, { headers: { Cookie: hrCookie } })).json();
    assert(hrReqs.requests.some((r: { id: string }) => r.id === reqId), "HR should see attendance unlock request");
    const hrApprove = await fetch(`${BASE}/api/unlock-requests/${encodeURIComponent(reqId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: hrCookie },
      body: JSON.stringify({ action: "approve_unlock", grantedMinutes: 240 }),
    });
    assert(hrApprove.status === 403, `ADMIN_HR must get 403 on approving unlock request (A2), got ${hrApprove.status}`);

    // Manager approves 240-min timed unlock -> supervisor CAN now edit!
    const mgrApprove = await fetch(`${BASE}/api/unlock-requests/${encodeURIComponent(reqId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: mgrCookie },
      body: JSON.stringify({ action: "approve_unlock", grantedMinutes: 240 }),
    });
    assert(mgrApprove.status === 200, "MANAGER approve timed unlock failed");

    const supDuringWindow = await fetch(`${BASE}/api/attendance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: supCookie },
      body: JSON.stringify({ unitId: "u_exec", dateKey: "2026-12-24", records: [{ workerId: sampleWId, status: "present", overtime: 2 }] }),
    });
    assert(supDuringWindow.status === 200, `SUPERVISOR must edit during active timed window, got ${supDuringWindow.status}`);

    // Simulate expired window -> auto-relock!
    await prisma.slotUnlock.update({
      where: { unitId_dateKey: { unitId: "u_exec", dateKey: "2026-12-24" } },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const supAfterExpiry = await fetch(`${BASE}/api/attendance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: supCookie },
      body: JSON.stringify({ unitId: "u_exec", dateKey: "2026-12-24", records: [{ workerId: sampleWId, status: "present", overtime: 0 }] }),
    });
    assert(supAfterExpiry.status === 423, `SUPERVISOR must be auto-relocked after expiry, got ${supAfterExpiry.status}`);

    // Clean up lock/unlock/request
    await prisma.unlockRequest.deleteMany({ where: { id: reqId } });
    await prisma.slotUnlock.deleteMany({ where: { unitId: "u_exec", dateKey: "2026-12-24" } });
    await fetch(`${BASE}/api/months/1405-10/lock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: mgrCookie },
      body: JSON.stringify({ locked: false, reason: "بازگشایی پس از تست" }),
    });
    console.log("  ✅ MANAGER zero-lock + timed unlock request + HR read-only (A2) + auto-expiry verified");
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: [supId, hrId] } } });
  }

  const remainingUsers = await prisma.user.count();
  assert(remainingUsers === 1, `expected only 1 manager user left, got ${remainingUsers}`);
  console.log("\n=== ALL V3 CHECKS PASSED 100%! ===");
}

main()
  .catch((e) => {
    console.error("VERIFY V3 FAILED:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
