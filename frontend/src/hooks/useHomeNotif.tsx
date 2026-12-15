import { AppNotification } from "@/services/addtoSessionNotifications";
import { useQuery } from "@tanstack/react-query";

export const useUserNotifications = () => {
  return useQuery<AppNotification[]>({
    queryKey: ["userNotifications"],
    queryFn: async () => {
      return [];
    },
    initialData: [],
    staleTime: Infinity,
    // 👇 السطور دي هي اللي هتحل المشكلة وتمنع المسح التلقائي 👇
    gcTime: Infinity, // عشان الكاش ميتشالش من الميموري (Garbage Collection)
    refetchOnMount: false, // ميعملش ريفريش لما الكومبوننت يفتح
    refetchOnWindowFocus: false, // ميعملش ريفريش لما الموبايل يعمل Focus
    refetchOnReconnect: false, // ميعملش ريفريش لو النت فصل ورجع
  });
};
