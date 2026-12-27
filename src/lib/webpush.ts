import * as webpush from "web-push";
import { prisma } from "./prisma";

let vapidConfigured = false;

export function getVapidPublicKey(): string {
  return (process.env.VAPID_PUBLIC_KEY || "").trim();
}

function ensureVapid(): boolean {
  if (vapidConfigured) return true;
  const pub = (process.env.VAPID_PUBLIC_KEY || "").trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (process.env.VAPID_SUBJECT || "mailto:admin@example.com").trim();
  if (!pub || !priv) return false;
  try {
    webpush.setVapidDetails(subject, pub, priv);
    vapidConfigured = true;
    return true;
  } catch {
    return false;
  }
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export async function sendWebPushToUsers(userIds: string[], payload: PushPayload): Promise<{ sent: number; failed: number }> {
  if (!userIds.length || !ensureVapid()) {
    return { sent: 0, failed: 0 };
  }
  const uniqueIds = Array.from(new Set(userIds));
  const subs = await prisma.pushSubscription.findMany({
    where: { userId: { in: uniqueIds } },
  });
  if (!subs.length) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];
  const json = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/",
    tag: payload.tag || "karkard-notif",
  });

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          json,
          { TTL: 3600 }
        );
        sent++;
      } catch (err: unknown) {
        failed++;
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: expiredIds } } }).catch(() => null);
  }
  return { sent, failed };
}

export async function notifyUsers(params: {
  userIds: string[];
  category: "reminder" | "warning" | "birthday" | "general" | "comment";
  title: string;
  body: string;
  linkTab?: string;
  senderName?: string;
  sendPush?: boolean;
}): Promise<{ created: number; pushSent: number }> {
  const uniqueIds = Array.from(new Set(params.userIds.filter(Boolean)));
  if (!uniqueIds.length) return { created: 0, pushSent: 0 };

  await prisma.userNotification.createMany({
    data: uniqueIds.map((userId) => ({
      userId,
      category: params.category,
      title: params.title,
      body: params.body,
      linkTab: params.linkTab || "",
      senderName: params.senderName || "",
    })),
  });

  let pushSent = 0;
  if (params.sendPush !== false) {
    const res = await sendWebPushToUsers(uniqueIds, {
      title: params.title,
      body: params.body,
      url: "/",
      tag: `karkard-${params.category}`,
    });
    pushSent = res.sent;
  }
  return { created: uniqueIds.length, pushSent };
}

export async function cleanupOldNotifications(): Promise<number> {
  const now = Date.now();
  const readCutoff = new Date(now - 7 * 86400000);
  const generalCutoff = new Date(now - 30 * 86400000);
  const res = await prisma.userNotification.deleteMany({
    where: {
      OR: [
        { isRead: true, readAt: { lt: readCutoff } },
        { dismissedAt: { not: null, lt: readCutoff } },
        { createdAt: { lt: generalCutoff } },
      ],
    },
  });
  return res.count;
}
