import { QueryClient } from "@tanstack/react-query";

// 1. تعريف شكل الإشعار
export type AppNotification = {
  id: string;
  title: string;
  message: string;
  type: "success" | "error" | "info" | "warning";
  timestamp: number;
};

// 2. دالة الإضافة والتنظيف
export const addNotificationToCache = (
  queryClient: QueryClient,
  notificationParams: Omit<AppNotification, "id" | "timestamp">,
) => {
  const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
  const now = Date.now();

  const newNotification: AppNotification = {
    ...notificationParams,
    id: Math.random().toString(36).substring(7), // ID عشوائي سريع
    timestamp: now,
  };
  console.log("user done new thing", newNotification);

  queryClient.setQueryData<AppNotification[]>(
    ["userNotifications"],
    (oldNotifications) => {
      const currentNotifs = oldNotifications || [];

      // هنا بيحصل الـ Magic: بنفلتر الإشعارات القديمة اللي فات عليها 12 ساعة
      const validNotifs = currentNotifs.filter(
        (notif) => now - notif.timestamp < TWELVE_HOURS_MS,
      );

      // بنضيف الإشعار الجديد في أول المصفوفة عشان يظهر فوق
      return [newNotification, ...validNotifs];
    },
  );
};
