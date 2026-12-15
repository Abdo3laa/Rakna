import { StyledText } from "@/components/ui/styledText";
import { IParkingSlot, SlotStatus } from "@/constants/types";
import { useSlots } from "@/hooks/useSlots";
import { CarFront, MapPin } from "lucide-react-native";
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

const carImage = require("../../../assets/images/car.png");

// ============================================================================
// 🎨 StyleSheet (بدل className + inline styles)
// ============================================================================
const styles = StyleSheet.create({
  container: {
    width: "92%",
    height: "80%",
    position: "absolute",
    top: "7%",
    left: "4%",
    zIndex: 50,
    borderRadius: 35,
    backgroundColor: "rgba(17, 24, 39, 0.85)",
    borderWidth: 1,
    borderColor: "rgba(234, 179, 8, 0.7)",
    shadowColor: "#000",
    transformOrigin: "top right",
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
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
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
  badge: {
    position: "absolute",
    top: 0,
    left: 0,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    zIndex: 10,
  },
  slotCard: {
    marginBottom: 16,
    marginHorizontal: 8,
    flex: 1,
    height: 120,
    borderRadius: 16,
    borderWidth: 2,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  slotBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    zIndex: 10,
  },
  slotStatusBar: {
    position: "absolute",
    bottom: 0,
    width: "100%",
    height: 6,
  },
});

// ============================================================================
// 🧩 Slot Card Component
// ============================================================================
const SlotCard = ({ item, index }: { item: IParkingSlot; index: number }) => {
  const isOccupied = item.status === SlotStatus.OCCUPIED;
  const isReserved = item.status === SlotStatus.RESERVED;
  const isAssigned = item.status === SlotStatus.ASSIGNED;
  const isEmergency = item._id.startsWith("EMG");

  // Determine colors
  const getCardBgColor = () => {
    if (isOccupied) return "rgba(17, 24, 39, 1)";
    if (isReserved) return "rgba(30, 58, 138, 0.2)";
    if (isAssigned) return "rgba(126, 34, 206, 0.2)";
    if (isEmergency) return "rgba(127, 29, 29, 0.2)";
    return "rgba(17, 24, 39, 0.4)";
  };

  const getCardBorderColor = () => {
    if (isOccupied) return "rgba(234, 179, 8, 0.4)";
    if (isReserved) return "rgba(59, 130, 246, 0.5)";
    if (isAssigned) return "rgba(168, 85, 247, 0.5)";
    if (isEmergency) return "rgba(239, 68, 68, 0.4)";
    return "rgba(34, 197, 94, 0.3)";
  };

  const getStatusBarColor = () => {
    if (isOccupied) return "#E7872E";
    if (isReserved) return "#3b82f6";
    if (isAssigned) return "#a855f7";
    if (isEmergency) return "#ef4444";
    return "#22c55e";
  };

  const getStatusIcon = () => {
    if (isOccupied) {
      return (
        <Image
          source={carImage}
          style={{ height: "70%", width: "85%", resizeMode: "contain" }}
        />
      );
    }
    if (isReserved) {
      return (
        <View style={{ alignItems: "center" }}>
          <CarFront size={32} color="#3b82f6" opacity={0.5} />
          <StyledText
            style={{ fontSize: 10, marginTop: 4, color: "#60a5fa" }}
            className="font-titillium-bold"
          >
            RESERVED
          </StyledText>
        </View>
      );
    }
    if (isAssigned) {
      return (
        <View style={{ alignItems: "center" }}>
          <CarFront size={32} color="#a855f7" opacity={0.5} />
          <StyledText
            style={{ fontSize: 10, marginTop: 4, color: "#c084fc" }}
            className="font-titillium-bold"
          >
            INCOMING
          </StyledText>
        </View>
      );
    }
    return (
      <StyledText
        style={{
          fontSize: 48,
          fontWeight: "900",
          color: "rgba(34, 197, 94, 0.1)",
        }}
      >
        P
      </StyledText>
    );
  };

  return (
    <Animated.View
      entering={FadeInDown.delay(100 * index).springify()}
      style={[
        styles.slotCard,
        {
          backgroundColor: getCardBgColor(),
          borderColor: getCardBorderColor(),
          borderStyle:
            isEmergency && !isOccupied && !isAssigned && !isReserved
              ? "dashed"
              : "solid",
        },
      ]}
    >
      {/* Slot ID Badge */}
      <View
        style={[styles.slotBadge, { backgroundColor: "rgba(0, 0, 0, 0.4)" }]}
      >
        <StyledText
          style={{ fontSize: 10, color: "rgba(255, 255, 255, 0.7)" }}
          className="font-titillium-bold"
        >
          {item._id}
        </StyledText>
      </View>

      {/* Status Icon */}
      {getStatusIcon()}

      {/* Bottom Status Bar */}
      <View
        style={[styles.slotStatusBar, { backgroundColor: getStatusBarColor() }]}
      />
    </Animated.View>
  );
};

// ============================================================================
// 🎯 Main Component
// ============================================================================
export default function SlotsGrid({
  SharedStyles,
  isShown,
}: {
  SharedStyles: any;
  isShown: boolean;
}) {
  const { data: slots, isLoading } = useSlots();

  const freeSlotsLength = slots?.reduce((acc, curr) => {
    return curr.status === SlotStatus.AVAILABLE ? acc + 1 : acc;
  }, 0);

  return (
    <Animated.View
      pointerEvents={isShown ? "auto" : "none"}
      style={[styles.container, SharedStyles]}
    >
      <View style={styles.innerView}>
        {/* Header */}
        <View style={styles.headerContainer}>
          <View style={styles.headerIcon}>
            <MapPin size={20} color="#eab308" />
          </View>
          <StyledText
            style={{ fontSize: 28, marginLeft: 12 }}
            className="text-white font-titillium-bold tracking-wide"
          >
            Live Garage Map
          </StyledText>

          {/* Free Slots Badge */}
          <View
            style={[
              styles.badge,
              {
                backgroundColor:
                  freeSlotsLength && freeSlotsLength > 0
                    ? "#d97706"
                    : "#475569",
                transform: [
                  { rotate: "-45deg" },
                  { translateX: -3 },
                  { translateY: -40 },
                ],
              },
            ]}
          >
            <StyledText
              style={{
                fontSize: 10,
                color: "black",
                textTransform: "uppercase",
                fontWeight: "600",
                letterSpacing: 0.5,
              }}
            >
              {freeSlotsLength} / {slots?.length} FREE
            </StyledText>
          </View>
        </View>

        {/* Content */}
        {isLoading ? (
          <View
            style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
          >
            <ActivityIndicator size="large" color="#4ade80" />
            <StyledText
              style={{ fontSize: 16, marginTop: 16, color: "#4ade80" }}
              className="font-titillium-regular"
            >
              Syncing with sensors...
            </StyledText>
          </View>
        ) : (
          <FlatList
            showsVerticalScrollIndicator={false}
            numColumns={2}
            data={slots}
            keyExtractor={(item: IParkingSlot) => item._id}
            renderItem={({ item, index }) => (
              <SlotCard item={item} index={index} />
            )}
            ListEmptyComponent={() => (
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: 40,
                  marginTop: 40,
                }}
              >
                <View
                  style={{
                    backgroundColor: "#1f2937",
                    padding: 20,
                    borderRadius: 999,
                    marginBottom: 16,
                  }}
                >
                  <CarFront size={36} color="#4b5563" />
                </View>
                <StyledText
                  style={{ fontSize: 18, color: "#9ca3af" }}
                  className="font-titillium-regular"
                >
                  No slots configured yet
                </StyledText>
              </View>
            )}
            contentContainerStyle={{ flexGrow: 1, paddingBottom: 30 }}
          />
        )}
      </View>
    </Animated.View>
  );
}
