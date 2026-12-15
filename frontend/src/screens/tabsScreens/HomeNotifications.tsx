import { StyledText } from "@/components/ui/styledText";
import Colors from "@/constants/Colors";
import { useUserNotifications } from "@/hooks/useHomeNotif";
import {
  AlertTriangle,
  Bell,
  CheckCircle,
  Info,
  XCircle,
} from "lucide-react-native";
import React from "react";
import { ActivityIndicator, FlatList, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

interface NotificationsListProps {
  SharedStyles: any;
  isShown: boolean;
}

// ============================================================================
// 🎨 StyleSheet (مطابق تماماً لـ SlotsGrid لتوحيد الـ UI والـ Overlay)
// ============================================================================
const styles = StyleSheet.create({
  container: {
    width: "92%",
    height: "80%",
    position: "absolute",
    top: "7%",
    left: "4%",
    zIndex: 45, // أقل بسنة من السلوتس (50) عشان الزراير تفضل فوقه، أو زيه بالظبط
    borderRadius: 35,
    backgroundColor: "rgba(17, 24, 39, 0.85)", // نفس طبقة الزجاج الداكنة
    borderWidth: 1,
    borderColor: "rgba(234, 179, 8, 0.7)", // نفس البوردر الأصفر/البرتقالي الـ Premium
    shadowColor: "#000",
    transformOrigin: "top right", // عشان الأنميشن يفتح سكيل من عند زرار الجرس
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  innerView: {
    flex: 1,
    padding: 20,
  },
  headerContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
    marginTop: 8,
  },
  headerIcon: {
    backgroundColor: "rgba(234, 179, 8, 0.1)",
    padding: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(234, 179, 8, 0.2)",
    marginRight: 12,
  },
  notificationCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    marginBottom: 12,
    borderRadius: 16,
    backgroundColor: "rgba(31, 41, 55, 0.6)", // كارت داكن شفاف شوية متناسق مع الخلفية
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
  },
  iconContainer: {
    marginRight: 14,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
    marginTop: 40,
  },
  emptyIconBox: {
    backgroundColor: "#1f2937",
    padding: 20,
    borderRadius: 999,
    marginBottom: 16,
  },
});

// ============================================================================
// 🧩 Notification Item Component
// ============================================================================
const NotificationCard = ({ item }: { item: any }) => {
  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "success":
        return <CheckCircle color={Colors.garage[500]} size={22} />;
      case "error":
        return <XCircle color={Colors.danger[500]} size={22} />;
      case "warning":
        return <AlertTriangle color={Colors.danger[500]} size={22} />;
      default:
        return <Info color={Colors.main[500]} size={22} />;
    }
  };

  return (
    <View style={styles.notificationCard}>
      <View style={styles.iconContainer}>{getNotificationIcon(item.type)}</View>
      <View style={{ flex: 1 }}>
        <StyledText className="font-titillium-bold text-white text-base">
          {item.title}
        </StyledText>
        <StyledText className="text-gray-400 text-sm mt-1 font-titillium-regular">
          {item.message}
        </StyledText>
      </View>
    </View>
  );
};

// ============================================================================
// 🎯 Main Component
// ============================================================================
export default function NotificationsList({
  SharedStyles,
  isShown,
}: NotificationsListProps) {
  const { data: notifications, isLoading } = useUserNotifications();

  return (
    <Animated.View
      pointerEvents={isShown ? "auto" : "none"}
      style={[styles.container, SharedStyles]}
    >
      <View style={styles.innerView}>
        {/* Header */}
        <View style={styles.headerContainer}>
          <View style={styles.headerIcon}>
            <Bell size={20} color="#eab308" />
          </View>
          <StyledText
            style={{ fontSize: 26, marginLeft: 12 }}
            className="text-white font-titillium-bold tracking-wide"
          >
            Notification Center
          </StyledText>
        </View>

        {/* Content Flow */}
        {isLoading ? (
          <View
            style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
          >
            <ActivityIndicator size="large" color="#eab308" />
          </View>
        ) : (
          <FlatList
            showsVerticalScrollIndicator={false}
            data={notifications}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => <NotificationCard item={item} />}
            contentContainerStyle={{ flexGrow: 1, paddingBottom: 20 }}
            ListEmptyComponent={() => (
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIconBox}>
                  <Bell size={36} color="#4b5563" />
                </View>
                <StyledText
                  style={{ fontSize: 18, color: "#9ca3af" }}
                  className="font-titillium-regular"
                >
                  No notifications yet
                </StyledText>
              </View>
            )}
          />
        )}
      </View>
    </Animated.View>
  );
}
