import fs from "fs";
import path from "path";

let cachedFontCss: string | null = null;

function readFontBase64(filename: string): string | null {
  try {
    const filePath = path.join(process.cwd(), "public", "fonts", filename);
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath).toString("base64");
  } catch {
    return null;
  }
}

/**
 * Returns cached @font-face CSS with embedded base64 Vazirmatn woff2 fonts
 * so standalone exported HTML reports render crisp Persian typography offline
 * on mobile and desktop with zero external CDN dependencies.
 */
export function getVazirmatnFontCss(): string {
  if (cachedFontCss !== null) return cachedFontCss;

  const regular = readFontBase64("Vazirmatn-Regular.woff2");
  const medium = readFontBase64("Vazirmatn-Medium.woff2");
  const bold = readFontBase64("Vazirmatn-Bold.woff2");

  const rules: string[] = [];
  if (regular) {
    rules.push(
      `@font-face{font-family:'Vazirmatn';src:url('data:font/woff2;base64,${regular}') format('woff2');font-weight:400;font-style:normal;font-display:swap;}`
    );
  }
  if (medium) {
    rules.push(
      `@font-face{font-family:'Vazirmatn';src:url('data:font/woff2;base64,${medium}') format('woff2');font-weight:500 600;font-style:normal;font-display:swap;}`
    );
  }
  if (bold) {
    rules.push(
      `@font-face{font-family:'Vazirmatn';src:url('data:font/woff2;base64,${bold}') format('woff2');font-weight:700 900;font-style:normal;font-display:swap;}`
    );
  }

  cachedFontCss = rules.join("\n");
  return cachedFontCss;
}
