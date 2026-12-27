import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "پروژه خط انتقال گاز ۵۶ اینچ کارگاه نمونه - تبریز | کارکرد و ماشین‌آلات",
  description:
    "سامانه جامع حضور و غیاب پرسنل و ماشین‌آلات — شرکت نمونه (attendance.example.com)",
  manifest: "/manifest.json",
  icons: {
    icon: "/api/public/favicon",
    apple: "/api/public/favicon",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a1628",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href="/fonts/vazirmatn.css" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" href="/api/public/favicon" />
        <link rel="apple-touch-icon" href="/api/public/pwa-icon" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('karkard_theme');if(t==='dark'){document.documentElement.setAttribute('data-theme','dark');document.documentElement.classList.add('dark');}}catch(e){}if('serviceWorker'in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){});});}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
