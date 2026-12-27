# سامانه ثبت کارکرد پرسنل، ماشین‌آلات و آبدارخانه (`attendance-machinery-system`)

یک سامانه تحت وب (PWA) مبتنی بر **Next.js 15 + TypeScript + Prisma + SQLite** برای ثبت و مدیریت روزانه حضور و غیاب پرسنل، کارکرد ماشین‌آلات سبک و سنگین، مدیریت آبدارخانه/غذا و خروجی گزارش‌های رسمی اکسل و چاپی.

## امکانات اصلی
- **ثبت کارکرد روزانه پرسنل**: ثبت حضور، غیاب، مرخصی، ماموریت، اضافه‌کاری، انتقال و ماموریت مهمان بین واحدها با تقویم شمسی.
- **کارکرد ماشین‌آلات سبک و سنگین**: تفکیک استیجاری و شرکتی، ثبت ساعت/روز کارکرد، کسورات، نرخ ماهانه و خروجی روکش کارکرد.
- **بخش آبدارخانه و غذا**: محاسبه خودکار آمار ناهار و وعده‌های غذایی بر اساس حضور روزانه، انصرافی‌ها و تفکیک لوکیشن.
- **داشبورد مدیریتی و گزارش‌گیری**: خروجی اکسل فرمول‌دار (حضور و غیاب، لیست حقوق، کارکرد ماشین‌آلات)، روندهای ماهانه و ثبت تاریخچه تغییرات (Audit Log).
- **دسترسی نقش‌محور**: مدیر پروژه (`MANAGER`)، اداری و منابع انسانی (`ADMIN_HR`)، سرپرست کارگاه (`SITE_SUPERVISOR`)، سرپرست واحد (`SUPERVISOR`) و آبدارخانه (`PANTRY`).

## پیش‌نیازها
- Node.js 20+ (پیشنهادی: Node 22 LTS)
- npm 10+
- SQLite3 (برای بکاپ آنلاین روی سرور)

## راه‌اندازی سریع (محیط توسعه / محلی)

```bash
# 1. کپی فایل تنظیمات محیطی
cp .env.example .env

# 2. مقداردهی JWT_SECRET در فایل .env (مثلاً خروجی openssl rand -hex 32)

# 3. نصب پکیج‌ها
npm install

# 4. ایجاد دیتابیس SQLite و بارگذاری داده‌های نمونه
npm run db:push
npm run db:seed

# 5. اجرای محیط توسعه
npm run dev
```

پس از اجرا، سامانه در آدرس `http://localhost:3000` در دسترس است.
- **کاربر مدیر پیش‌فرض (نمونه)**: نام کاربری `admin` | رمز عبور `ChangeMe123!` *(حتماً پس از اولین ورود تغییر دهید)*

## استقرار روی سرور لینوکسی (Production + PM2 + Nginx)

```bash
cp .env.example .env
# ویرایش .env و تنظیم JWT_SECRET امن و USE_HTTPS="true"
npm ci
npx prisma db push
npx prisma generate
npm run db:seed   # فقط در نصب اولیه
npm run build

# فعال‌سازی حالت WAL روی SQLite
sqlite3 prisma/dev.db "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;"

# اجرا با PM2 روی پورت 3010 با محدودیت ایمن رم
pm2 start npm --name "attendance-app" --max-memory-restart 450M -- start -- -p 3010
pm2 save
```

### نمونه تنظیمات Nginx (HTTP/2 + gzip + کش استاتیک)

```nginx
upstream attendance_backend {
    server 127.0.0.1:3010;
    keepalive 32;
}

server {
    listen 443 ssl http2;
    server_name attendance.example.com;
    client_max_body_size 15M;

    location /_next/static/ {
        alias /var/www/attendance-machinery-system/.next/static/;
        expires 1y;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        access_log off;
    }

    location / {
        proxy_pass http://attendance_backend;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## بکاپ‌گیری و بازیابی امن (سازگار با WAL)
- **بکاپ آنلاین**: `sqlite3 prisma/dev.db ".backup '/path/to/backup.db'"`
- **بازیابی**: ابتدا سرویس را متوقف کنید، فایل‌های `prisma/dev.db-wal` و `prisma/dev.db-shm` را حذف کنید، سپس فایل `dev.db` بکاپ را جایگزین کرده و سرویس را مجدداً اجرا کنید.
