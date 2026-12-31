import React from "react";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { toFa } from "@/lib/jalali";
import { computeCalendarRange, resolveMonthlyLeaveQuota } from "@/lib/leave-fm06";
import { PrintControls } from "./PrintControls";

export const dynamic = "force-dynamic";

function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "12px",
        height: "12px",
        border: "1.2px solid #000",
        borderRadius: "2px",
        fontSize: "9.5px",
        fontWeight: 900,
        lineHeight: 1,
        verticalAlign: "middle",
        margin: "0 3px",
      }}
    >
      {checked ? "✓" : ""}
    </span>
  );
}

export default async function LeaveRequestPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const [leave, settings] = await Promise.all([
    prisma.leaveRequest.findUnique({
      where: { id },
      include: {
        worker: { select: { id: true, code: true, fullName: true, role: true } },
        unit: { select: { id: true, name: true, supervisorName: true } },
      },
    }),
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
  ]);

  if (!leave) notFound();
  if (user.role === "SUPERVISOR" && leave.unitId !== user.unitId) {
    notFound();
  }

  const travelPos = settings?.travelDaysPosition === "END" ? "END" : "START";
  const reqDays = leave.requestedDays > 0 ? leave.requestedDays : Math.max(1, Math.round(leave.durationDays));
  const reqTr = leave.requestedTravelDays || 0;
  let reqTo = leave.toDate;
  let reqReturn = leave.returnDate;
  if (!reqReturn) {
    try {
      const r = computeCalendarRange(leave.fromDate, reqDays, reqTr, travelPos);
      reqTo = r.toDate;
      reqReturn = r.returnDate;
    } catch {
      // keep existing
    }
  }

  const supDays = leave.supervisorApprovedDays ?? reqDays;
  const supTr = leave.supervisorApprovedTravelDays ?? reqTr;
  let supTo = leave.supervisorToDate || reqTo;
  let supReturn = leave.supervisorReturnDate || reqReturn;
  if (!leave.supervisorReturnDate) {
    try {
      const r = computeCalendarRange(leave.fromDate, supDays, supTr, travelPos);
      supTo = r.toDate;
      supReturn = r.returnDate;
    } catch {
      // keep existing
    }
  }

  const hasFinal = leave.status === "APPROVED" && leave.finalApprovedDays != null;
  const finDays = leave.finalApprovedDays ?? supDays;
  const finTr = leave.finalApprovedTravelDays ?? supTr;
  const finFrom = leave.finalFromDate || leave.fromDate;
  let finTo = leave.finalToDate || supTo;
  let finReturn = leave.finalReturnDate || supReturn;
  if (hasFinal && !leave.finalReturnDate) {
    try {
      const r = computeCalendarRange(finFrom, finDays, finTr, travelPos);
      finTo = r.toDate;
      finReturn = r.returnDate;
    } catch {
      // keep existing
    }
  }

  const fromParts = (hasFinal ? finFrom : leave.fromDate).split("/").map(Number);
  const quotaInfo = resolveMonthlyLeaveQuota(fromParts[0] || 1405, fromParts[1] || 1, settings);

  const showTravel =
    Boolean(settings?.travelDaysEnabled) || reqTr > 0 || supTr > 0 || finTr > 0;

  const logoSrc = settings?.logoDataUrl || "/icons/custom-192.png";
  const companyName = settings?.companyName || "شرکت نمونه صنعتی";

  return (
    <div style={{ background: "#e2e8f0", minHeight: "100vh", direction: "rtl" }}>
      <style>{`
        @page {
          size: A5 portrait;
          margin: 6mm;
        }
        @media print {
          html, body {
            width: 148mm;
            height: 210mm;
            background: #fff !important;
            margin: 0 !important;
            padding: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          .fm06-wrap {
            background: #fff !important;
            padding: 0 !important;
            margin: 0 !important;
            min-height: auto !important;
            display: block !important;
          }
          .fm06-sheet {
            width: 136mm !important;
            height: 196mm !important;
            margin: 0 auto !important;
            box-shadow: none !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      <PrintControls />

      <div
        className="fm06-wrap"
        style={{
          padding: "14px 8px",
          display: "flex",
          justifyContent: "center",
          fontFamily: "Vazirmatn, Tahoma, sans-serif",
        }}
      >
        <div
          className="fm06-sheet"
          style={{
            width: "136mm",
            height: "196mm",
            background: "#fff",
            color: "#000",
            boxSizing: "border-box",
            padding: "1.8mm",
            border: "2px solid #000",
            borderRadius: "7px",
            boxShadow: "0 8px 28px rgba(15,23,42,0.18)",
            display: "flex",
            flexDirection: "column",
            fontSize: "9.2px",
            lineHeight: 1.48,
          }}
        >
          <div
            style={{
              flex: 1,
              border: "1px solid #000",
              borderRadius: "4px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              overflow: "hidden",
            }}
          >
            {/* Header */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "27mm 1fr 33mm",
                borderBottom: "1.2px solid #000",
                height: "19mm",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  borderLeft: "1px solid #000",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "2px",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={logoSrc}
                  alt={companyName}
                  style={{ maxHeight: "12.5mm", maxWidth: "23mm", objectFit: "contain" }}
                />
                <span style={{ fontSize: "6.5px", fontWeight: 800, marginTop: "1px" }}>
                  {companyName}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  textAlign: "center",
                  padding: "2px 4px",
                }}
              >
                <div style={{ fontSize: "13px", fontWeight: 900 }}>
                  درخواست و حکم مرخصی <span style={{ fontSize: "9px" }}>(روزانه)</span>
                </div>
                <div style={{ fontSize: "8px", color: "#334155", marginTop: "1px" }}>
                  شماره سند: <strong>{toFa(leave.formNumber)}</strong>
                </div>
              </div>
              <div
                style={{
                  borderRight: "1px solid #000",
                  padding: "3px 5px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  gap: "3px",
                  fontSize: "8.5px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>کد سند:</span>
                  <strong dir="ltr">FM06</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>تاریخ:</span>
                  <strong>{toFa(leave.requestDate)}</strong>
                </div>
              </div>
            </div>

            {/* Row 1: Sections 1 & 2 */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 48mm",
                borderBottom: "1px solid #000",
                padding: "3.5px 6px",
              }}
            >
              <div>
                <strong>۱- نام و نام خانوادگی:</strong> {leave.worker.fullName}
              </div>
              <div style={{ borderRight: "1px solid #000", paddingRight: "6px" }}>
                <strong>۲- کد پرسنلی:</strong>{" "}
                <span dir="ltr" style={{ fontWeight: 700 }}>{leave.worker.code}</span>
              </div>
            </div>

            {/* Row 2: Sections 3 & 4 */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 48mm",
                borderBottom: "1px solid #000",
                padding: "3.5px 6px",
              }}
            >
              <div>
                <strong>۳- عنوان شغل:</strong> {leave.worker.role}
              </div>
              <div style={{ borderRight: "1px solid #000", paddingRight: "6px" }}>
                <strong>۴- واحد سازمانی:</strong> {leave.unit.name}
              </div>
            </div>

            {/* Row 3: Sections 5 & 6 */}
            <div
              style={{
                borderBottom: "1px solid #000",
                padding: "4px 6px",
                display: "flex",
                flexDirection: "column",
                gap: "2.5px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "4px" }}>
                <div>
                  <strong>۵- تاریخ شروع و پایان درخواستی:</strong> از{" "}
                  <strong>{toFa(leave.fromDate)}</strong> تا پایان <strong>{toFa(reqTo)}</strong>
                </div>
                <div>
                  <strong>۶- مدت درخواستی:</strong> <strong>{toFa(reqDays)}</strong> روز
                  {showTravel ? <> + <strong>{toFa(reqTr)}</strong> روز توراهی</> : null}
                </div>
              </div>
              <div>
                <strong>تاریخ حضور در کارگاه (بازگشت):</strong> <strong>{toFa(reqReturn)}</strong>{" "}
                <span style={{ fontSize: "7.8px", color: "#334155" }}>(با احتساب جمعه و تعطیلات رسمی)</span>
              </div>
            </div>

            {/* Row 4: Section 7 */}
            <div
              style={{
                borderBottom: "1.2px solid #000",
                padding: "4.5px 6px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div>
                <strong>۷- نوع مرخصی:</strong>{" "}
                استحقاقی <CheckBox checked={leave.leaveType === "ENTITLEMENT"} />{" "}
                بدون حقوق <CheckBox checked={leave.leaveType === "UNPAID"} />{" "}
                با ذکر علت <CheckBox checked={leave.leaveType === "WITH_REASON"} />
                {leave.reason ? ` (${leave.reason})` : ""}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "2px" }}>
                <div>
                  تاریخ تقاضا: <strong>{toFa(leave.requestDate)}</strong>
                </div>
                <div style={{ minWidth: "38mm", textAlign: "center" }}>
                  امضاء متقاضی: ............................
                </div>
              </div>
            </div>

            {/* Row 5: Section 8 */}
            <div
              style={{
                borderBottom: "1.2px solid #000",
                padding: "4.5px 6px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div>
                <strong>۸- کارگزینی:</strong> متقاضی استحقاق استفاده از{" "}
                <strong>{toFa(hasFinal ? finDays : supDays)}</strong> روز مرخصی را{" "}
                دارد <CheckBox checked={leave.hasEntitlement} />{" "}
                ندارد <CheckBox checked={!leave.hasEntitlement} />
              </div>
              <div style={{ fontSize: "8.2px", color: "#334155" }}>
                {quotaInfo.label} | مرخصی باقی مانده پس از پایان مرخصی فوق{" "}
                <strong>{toFa(leave.remainingBalance)}</strong> روز است.
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "3px" }}>
                <div>نام و نام خانوادگی: ............................</div>
                <div style={{ minWidth: "38mm", textAlign: "center" }}>
                  تاریخ و امضاء: ............................
                </div>
              </div>
            </div>

            {/* Row 6: Section 9 */}
            <div
              style={{
                borderBottom: "1.2px solid #000",
                padding: "4.5px 6px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div>
                <strong>۹- اینجانب</strong>{" "}
                {leave.substituteName ? (
                  <strong>{leave.substituteName}</strong>
                ) : (
                  "...................................................."
                )}{" "}
                متعهد می‌شوم در غیاب نامبرده کارهای مربوط به ایشان را انجام دهم.
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <div style={{ minWidth: "38mm", textAlign: "center" }}>
                  تاریخ و امضاء: ............................
                </div>
              </div>
            </div>

            {/* Row 7: Section 10 (Unit Supervisor) */}
            <div
              style={{
                borderBottom: "1.2px solid #000",
                padding: "4.5px 6px",
                display: "flex",
                flexDirection: "column",
                gap: "3.5px",
              }}
            >
              <div>
                <strong>۱۰- اظهار نظر سرپرست واحد:</strong> با مرخصی به مدت{" "}
                <strong>{toFa(supDays)} روز</strong>
                {showTravel ? <> + <strong>{toFa(supTr)} روز توراهی</strong></> : null}{" "}
                (از <strong>{toFa(leave.fromDate)}</strong> تا <strong>{toFa(supTo)}</strong> — حضور در کارگاه:{" "}
                <strong>{toFa(supReturn)}</strong>)
              </div>
              <div>
                موافقت می‌شود <CheckBox checked={leave.supervisorDecision === "APPROVED"} />{" "}
                موافقت نمی‌شود <CheckBox checked={leave.supervisorDecision === "REJECTED"} />
                {leave.supervisorDecision === "REJECTED" && leave.supervisorNote
                  ? ` — علت: ${leave.supervisorNote}`
                  : ""}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "2px" }}>
                <div>
                  نام و نام خانوادگی: <strong>{leave.supervisorName || "—"}</strong>
                </div>
                <div style={{ minWidth: "38mm", textAlign: "center" }}>
                  تاریخ و امضاء: {leave.supervisorDate ? toFa(leave.supervisorDate) : "...................."}
                </div>
              </div>
            </div>

            {/* Row 8: Section 11 (Final Approver) */}
            <div
              style={{
                padding: "4.5px 6px",
                display: "flex",
                flexDirection: "column",
                gap: "3.5px",
              }}
            >
              <div>
                <strong>۱۱- تصویب‌کننده (سرپرست کارگاه / مدیر):</strong>{" "}
                {leave.status === "APPROVED" ? (
                  <>
                    با مرخصی به مدت <strong>{toFa(finDays)} روز</strong>
                    {showTravel ? <> + <strong>{toFa(finTr)} روز توراهی</strong></> : null} (از{" "}
                    <strong>{toFa(finFrom)}</strong> تا <strong>{toFa(finTo)}</strong> — حضور در کارگاه:{" "}
                    <strong>{toFa(finReturn)}</strong>) موافقت و تصویب گردید.
                  </>
                ) : leave.status === "REJECTED" ? (
                  "درخواست رد گردید."
                ) : leave.status === "CANCELLED" ? (
                  "حکم مرخصی لغو گردید."
                ) : (
                  "در انتظار تصمیم و تصویب نهایی."
                )}
              </div>
              {leave.approverNote ? (
                <div style={{ fontSize: "8.4px" }}>توضیحات: {leave.approverNote}</div>
              ) : null}
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "3px" }}>
                <div>
                  نام و نام خانوادگی:{" "}
                  <strong>{leave.approverName || "............................"}</strong>
                </div>
                <div style={{ minWidth: "38mm", textAlign: "center" }}>
                  تاریخ و امضاء: {leave.approverDate ? toFa(leave.approverDate) : "...................."}
                </div>
              </div>
            </div>

            {/* Footer: 3 Copies */}
            <div
              style={{
                borderTop: "1.2px solid #000",
                padding: "3.5px 6px",
                display: "flex",
                justifyContent: "space-between",
                fontWeight: 800,
                fontSize: "8.5px",
                background: "#f8fafc",
                flexShrink: 0,
              }}
            >
              <span>نسخه اول: مستخدم</span>
              <span>نسخه دوم: کارگزینی</span>
              <span>نسخه سوم: واحد مربوطه</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
