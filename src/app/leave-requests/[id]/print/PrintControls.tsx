"use client";

import React from "react";

export function PrintControls() {
  return (
    <div
      className="no-print"
      style={{
        display: "flex",
        justifyContent: "center",
        gap: "8px",
        padding: "10px",
        background: "#f1f5f9",
        borderBottom: "1px solid #cbd5e1",
        fontFamily: "Vazirmatn, Tahoma, sans-serif",
      }}
    >
      <button
        type="button"
        onClick={() => window.print()}
        style={{
          padding: "7px 18px",
          borderRadius: "10px",
          background: "#0f172a",
          color: "#fff",
          fontWeight: 800,
          fontSize: "12.5px",
          border: "none",
          cursor: "pointer",
        }}
      >
        چاپ فرم FM06 (قطع A5 عمودی)
      </button>
      <button
        type="button"
        onClick={() => window.close()}
        style={{
          padding: "7px 14px",
          borderRadius: "10px",
          background: "#fff",
          color: "#334155",
          fontWeight: 700,
          fontSize: "12.5px",
          border: "1px solid #cbd5e1",
          cursor: "pointer",
        }}
      >
        بستن
      </button>
    </div>
  );
}
