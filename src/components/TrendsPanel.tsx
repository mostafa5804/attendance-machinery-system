"use client";

import React, { useEffect, useState } from "react";
import { Folder, Search, TrendingUp } from "lucide-react";
import { fmtRial, toFa } from "@/lib/jalali";

interface TrendRow {
  mk: string;
  title: string;
  pHours: number;
  pOt: number;
  attRate: number;
  lightPay: number;
  heavyPay: number;
  rentedHrs?: number;
  companyHrs?: number;
}

interface DowntimeSummary {
  stopNoWork: number;
  stopUnavailable: number;
  stopRepair: number;
  stopWeather: number;
  rentedActiveHrs: number;
  companyActiveHrs: number;
  rentedTotalPay: number;
}

interface TopDowntimeMachine {
  id: string;
  code: string;
  type: string;
  ownerName: string;
  ownershipType: string;
  breakdown: number;
  standby: number;
  repair: number;
}

interface Props {
  workers: { id: string; code: string; fullName: string }[];
  isHrOnly?: boolean;
  onOpenWorkerLifetime: (workerId: string) => void;
}

function SimpleBarSVG({
  title,
  items,
  color,
  fmtFn,
}: {
  title: string;
  items: { label: string; val: number }[];
  color: string;
  fmtFn: (v: number) => string;
}) {
  const maxV = Math.max(1, ...items.map((i) => i.val));
  const w = 380;
  const h = 160;
  const padB = 34;
  const padT = 22;
  const gap = 8;
  const slotW = (w - 36) / Math.max(items.length, 1);
  const barW = Math.min(44, Math.max(12, Math.floor(slotW - gap)));

  return (
    <div className="card">
      <div className="section-title" style={{ marginBottom: "6px", fontSize: "12.5px" }}>
        {title}
      </div>
      <div className="svg-chart-box">
        <svg viewBox={`0 0 ${w} ${h}`} xmlns="http://www.w3.org/2000/svg">
          <line x1="18" y1={h - padB} x2={w - 10} y2={h - padB} stroke="#CBD5E1" strokeWidth="1" />
          {items.map((it, idx) => {
            const bh = Math.max(4, Math.round((it.val / maxV) * (h - padB - padT)));
            const x = 18 + idx * slotW + (slotW - barW) / 2;
            const y = h - padB - bh;
            return (
              <g key={idx}>
                <rect x={x} y={y} width={barW} height={bh} rx="4" fill={color} />
                <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0B1220">
                  {fmtFn(it.val)}
                </text>
                <text x={x + barW / 2} y={h - 12} textAnchor="middle" fontSize="8.5" fill="#334155">
                  {it.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function TrendsPanel({ workers, isHrOnly, onOpenWorkerLifetime }: Props) {
  const [rows, setRows] = useState<TrendRow[]>([]);
  const [downtime, setDowntime] = useState<DowntimeSummary | null>(null);
  const [topMachines, setTopMachines] = useState<TopDowntimeMachine[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/trends")
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (Array.isArray(d.rows)) setRows(d.rows);
        if (d.downtimeSummary) setDowntime(d.downtimeSummary);
        if (Array.isArray(d.topDowntimeMachines)) setTopMachines(d.topDowntimeMachines);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const q = search.trim().toLowerCase();
  const matchedW = q
    ? workers.filter((w) => `${w.fullName} ${w.code}`.toLowerCase().includes(q)).slice(0, 8)
    : workers.slice(0, 5);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <section className="card card-navy-top">
        <div className="section-title">
          <TrendingUp size={16} /> روند و مقایسه ماهانه پروژه
        </div>
        <p className="wcard-sub" style={{ marginTop: "3px" }}>
          {isHrOnly
            ? "مقایسه خودکار ساعات کارکرد پرسنل، اضافه‌کاری و نرخ حضور در ماه‌های ثبت‌شده."
            : "مقایسه خودکار ساعات کارکرد پرسنل، اضافه‌کاری، نرخ حضور و مبلغ کارکرد ماشین‌آلات سبک و سنگین در ۱۰ ماه واقعی ثبت‌شده."}
        </p>
      </section>

      {loading ? (
        <div className="card">در حال محاسبه روند ماهانه...</div>
      ) : (
        <>
          <div className="trend-grid">
            <SimpleBarSVG
              title="مجموع ساعات کارکرد پرسنل (ماهانه)"
              items={rows.map((r) => ({ label: r.title.split(" ")[0], val: r.pHours }))}
              color="#0F2942"
              fmtFn={(v) => toFa(v)}
            />
            <SimpleBarSVG
              title="ساعات اضافه‌کاری (ماهانه)"
              items={rows.map((r) => ({ label: r.title.split(" ")[0], val: r.pOt }))}
              color="#D97706"
              fmtFn={(v) => toFa(v)}
            />
            {!isHrOnly && (
              <>
                <SimpleBarSVG
                  title="کارکرد ماشین‌آلات سبک (میلیون ریال)"
                  items={rows.map((r) => ({ label: r.title.split(" ")[0], val: Math.round(r.lightPay / 1e6) }))}
                  color="#047857"
                  fmtFn={(v) => toFa(v)}
                />
                <SimpleBarSVG
                  title="کارکرد ماشین‌آلات سنگین (میلیون ریال)"
                  items={rows.map((r) => ({ label: r.title.split(" ")[0], val: Math.round(r.heavyPay / 1e6) }))}
                  color="#1D4ED8"
                  fmtFn={(v) => toFa(v)}
                />
              </>
            )}
          </div>

          <section className="card">
            <div className="section-title" style={{ marginBottom: "8px" }}>
              جدول مقایسه ماه‌به‌ماه
            </div>
            <div className="table-wrap">
              <table className="indiv-table">
                <thead>
                  <tr>
                    <th>ماه / سال</th>
                    <th>کل ساعات پرسنل</th>
                    <th>اضافه‌کاری</th>
                    <th>نرخ حضور</th>
                    {!isHrOnly && (
                      <>
                        <th>مبلغ سبک (ریال)</th>
                        <th>مبلغ سنگین (ریال)</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.mk}>
                      <td><strong>{r.title}</strong></td>
                      <td>{toFa(r.pHours)} س</td>
                      <td>{toFa(r.pOt)} س</td>
                      <td>{toFa(r.attRate)}٪</td>
                      {!isHrOnly && (
                        <>
                          <td>{fmtRial(r.lightPay)}</td>
                          <td>{fmtRial(r.heavyPay)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {!isHrOnly && downtime && (
            <section className="card" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div className="section-title">تحلیل توقفات ماشین‌آلات (۴ علت رسمی) و بهره‌وری ناوگان</div>
              <div className="downtime-grid">
                <div className="downtime-card">
                  <div className="kpi-label">نبود کار (روز-دستگاه)</div>
                  <div className="kpi-val">{toFa(downtime.stopNoWork)}</div>
                </div>
                <div className="downtime-card sev-info">
                  <div className="kpi-label">نبود دستگاه</div>
                  <div className="kpi-val">{toFa(downtime.stopUnavailable)}</div>
                </div>
                <div className="downtime-card sev-high">
                  <div className="kpi-label">تعمیرات</div>
                  <div className="kpi-val" style={{ color: "#DC2626" }}>{toFa(downtime.stopRepair)}</div>
                </div>
                <div className="downtime-card sev-info">
                  <div className="kpi-label">شرایط جوی</div>
                  <div className="kpi-val">{toFa(downtime.stopWeather)}</div>
                </div>
                <div className="downtime-card sev-ok">
                  <div className="kpi-label">کارکرد استیجاری / شرکتی</div>
                  <div className="kpi-val" style={{ fontSize: "13px" }}>
                    {toFa(downtime.rentedActiveHrs)} / {toFa(downtime.companyActiveHrs)} س
                  </div>
                </div>
              </div>
              <SimpleBarSVG
                title="توزیع علل توقف ثبت‌شده ماشین‌آلات"
                items={[
                  { label: "نبود کار", val: downtime.stopNoWork },
                  { label: "نبود دستگاه", val: downtime.stopUnavailable },
                  { label: "تعمیرات", val: downtime.stopRepair },
                  { label: "شرایط جوی", val: downtime.stopWeather },
                ]}
                color="#DC2626"
                fmtFn={(v) => toFa(v)}
              />
              {topMachines.length > 0 && (
                <div className="table-wrap">
                  <div style={{ fontWeight: 700, fontSize: "12px", color: "#0F2942", marginBottom: "6px" }}>
                    دستگاه‌های با بیشترین روز توقف و خرابی
                  </div>
                  <table className="indiv-table">
                    <thead>
                      <tr>
                        <th>کد</th>
                        <th>نوع دستگاه</th>
                        <th>مالک</th>
                        <th>مالکیت</th>
                        <th>خرابی (روز)</th>
                        <th>تعمیرات</th>
                        <th>استندبای (روز)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topMachines.map((tm) => (
                        <tr key={tm.id}>
                          <td>{tm.code}</td>
                          <td><strong>{tm.type}</strong></td>
                          <td>{tm.ownerName || "—"}</td>
                          <td>{tm.ownershipType === "RENTED" ? "استیجاری" : "شرکتی"}</td>
                          <td style={{ color: "#DC2626", fontWeight: 700 }}>{toFa(tm.breakdown)}</td>
                          <td>{toFa(tm.repair)}</td>
                          <td>{toFa(tm.standby)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}

      <section className="card">
        <div className="section-title" style={{ marginBottom: "6px" }}>
          <Search size={15} /> جستجوی تاریخچه چندواحد‌ای نیرو
        </div>
        <div className="search-wrap" style={{ marginBottom: "8px" }}>
          <span className="search-ico">
            <Search size={14} />
          </span>
          <input
            className="search-input"
            placeholder="نام یا کد پرسنلی را وارد کنید..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
          {matchedW.length ? (
            matchedW.map((w) => (
              <button
                key={w.id}
                type="button"
                className="btn-secondary"
                style={{ padding: "4px 9px", fontSize: "11px" }}
                onClick={() => onOpenWorkerLifetime(w.id)}
              >
                <Folder size={12} /> {w.fullName} ({toFa(w.code)})
              </button>
            ))
          ) : (
            <span className="wcard-sub">موردی یافت نشد.</span>
          )}
        </div>
      </section>
    </div>
  );
}
