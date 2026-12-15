import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";

import { StyledText } from "@/components/ui/styledText";
import Colors from "@/constants/Colors";
import { Vehicle } from "@/constants/types";
import { useSocket } from "@/hooks/SocketContext";
import { useConfirmReservation } from "@/hooks/useReservations";
import { useUser } from "@/hooks/useUsers";
import BottomSheet, {
  BottomSheetScrollView,
  TouchableOpacity,
} from "@gorhom/bottom-sheet";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { router } from "expo-router";
import {
  Car,
  ChevronRight,
  Clock,
  CreditCard,
  MapPin,
  Wallet,
  Zap,
} from "lucide-react-native";
import { RefObject, useEffect, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";

export const Reserver = ({
  bottomSheetRef,
}: {
  bottomSheetRef: RefObject<BottomSheet | null>;
}) => {
  const [plateNumber, setPlateNumber] = useState("");
  const [startTime, setStartTime] = useState(new Date());
  const [endTime, setEndTime] = useState(
    new Date(new Date().getTime() + 60 * 60 * 1000),
  );
  const [paymentType, setPaymentType] = useState<"CARD" | "CASH">("CARD");
  const [isReservingNow, setIsReservingNow] = useState(false);

  const { data: user, isLoading } = useUser();
  const socket = useSocket();
  const { mutate: handleConfirmReservation, isPending } =
    useConfirmReservation();

  useEffect(() => {
    if (!socket) return;
    socket.on("custom_pong", (data) => {
      console.log("Server says:", data.message);
    });
    return () => {
      socket.off("custom_pong");
    };
  }, [socket]);

  const handleAndroidPicker = (
    currentMode: "date" | "time",
    isStart: boolean,
  ) => {
    DateTimePickerAndroid.open({
      value: isStart ? startTime : endTime,
      mode: currentMode,
      is24Hour: true,
      onChange: (event, selectedDate) => {
        if (event.type === "dismissed") return;
        if (selectedDate) {
          if (isStart) {
            setStartTime(selectedDate);
            if (currentMode === "date") handleAndroidPicker("time", true);
          } else {
            setEndTime(selectedDate);
            if (currentMode === "date") handleAndroidPicker("time", false);
          }
        }
      },
    });
  };

  if (isLoading || isPending) {
    return (
      <SafeAreaView>
        <ActivityIndicator />
      </SafeAreaView>
    );
  }

  return (
    <BottomSheetScrollView contentContainerStyle={styles.scrollContent}>
      {/* ─── 1. Header ─── */}
      <View style={styles.headerCard}>
        <View>
          <StyledText style={styles.headerTitle}>Main Garage</StyledText>
          <View style={styles.headerLocationRow}>
            <MapPin size={14} color={Colors.garage[400]} />
            <StyledText style={styles.headerLocationText}>
              Ahmed Qmaha St. Alexandria
            </StyledText>
          </View>
        </View>
        <View style={styles.headerIconWrapper}>
          <Car size={24} color={Colors.main[900]} />
        </View>
      </View>

      {/* ─── 2. Vehicle Selection ─── */}
      <View style={styles.section}>
        <StyledText style={styles.sectionLabel}>Select Vehicle</StyledText>
        <BottomSheetScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.vehicleList}
        >
          {user?.Vehicles?.map((item: Vehicle, index: number) => {
            const isSelected = plateNumber === item.plate;
            return (
              <TouchableOpacity
                key={item.plate || index}
                onPress={() => setPlateNumber(item.plate)}
                style={[
                  styles.vehicleItem,
                  isSelected
                    ? styles.vehicleItemSelected
                    : styles.vehicleItemDefault,
                ]}
                activeOpacity={0.7}
              >
                <Car
                  size={18}
                  color={isSelected ? Colors.main[950] : Colors.garage[400]}
                />
                <StyledText
                  style={[
                    styles.vehiclePlate,
                    isSelected
                      ? styles.vehiclePlateSelected
                      : styles.vehiclePlateDefault,
                  ]}
                >
                  {item.plate}
                </StyledText>
              </TouchableOpacity>
            );
          })}
        </BottomSheetScrollView>
      </View>

      {/* ─── 3. Duration ─── */}
      <View style={styles.section}>
        <StyledText style={styles.sectionLabel}>Duration</StyledText>
        <View style={styles.durationCard}>
          {/* Entry Row */}
          <View style={styles.entryRow}>
            <View style={styles.timeRowHeader}>
              <View style={styles.timeIconWrapper}>
                <Clock size={16} color={Colors.garage[200]} />
              </View>
              <StyledText style={styles.timeLabel}>Entry</StyledText>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => {
                setIsReservingNow(!isReservingNow);
                setStartTime(new Date());
              }}
              style={[
                styles.nowButton,
                isReservingNow
                  ? styles.nowButtonActive
                  : styles.nowButtonInactive,
              ]}
            >
              <Zap
                size={14}
                color={isReservingNow ? "white" : Colors.garage[400]}
              />
              <StyledText
                style={[
                  styles.nowButtonText,
                  isReservingNow
                    ? styles.nowButtonTextActive
                    : styles.nowButtonTextInactive,
                ]}
              >
                NOW
              </StyledText>
            </TouchableOpacity>
          </View>

          {isReservingNow ? (
            <View style={styles.immediateAccessBox}>
              <StyledText style={styles.immediateAccessText}>
                Immediate Access
              </StyledText>
            </View>
          ) : (
            <View style={styles.pickerWrapper}>
              {Platform.OS === "ios" ? (
                <DateTimePicker
                  mode="datetime"
                  value={startTime}
                  onChange={(e, d) => d && setStartTime(d)}
                  themeVariant="dark"
                />
              ) : (
                <TouchableOpacity
                  onPress={() => handleAndroidPicker("date", true)}
                  style={styles.androidPickerButton}
                >
                  <StyledText style={styles.androidPickerText}>
                    {startTime.toLocaleString()}
                  </StyledText>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Exit Row */}
          <View style={styles.exitRow}>
            <View style={styles.timeRowHeader}>
              <View style={styles.exitIconWrapper}>
                <Clock size={16} color={Colors.main[900]} />
              </View>
              <StyledText style={styles.exitLabel}>Exit</StyledText>
            </View>

            {Platform.OS === "ios" ? (
              <DateTimePicker
                mode="datetime"
                value={endTime}
                onChange={(e, d) => d && setEndTime(d)}
                themeVariant="dark"
                accentColor={Colors.main[900]}
              />
            ) : (
              <TouchableOpacity
                onPress={() => handleAndroidPicker("date", false)}
                style={styles.androidPickerButton}
              >
                <StyledText style={styles.androidPickerText}>
                  {endTime.toLocaleString()}
                </StyledText>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      {/* ─── 4. Payment ─── */}
      <View style={styles.section}>
        <StyledText style={styles.sectionLabel}>Payment</StyledText>

        {/* Toggle */}
        <View style={styles.paymentToggle}>
          <TouchableOpacity
            onPress={() => setPaymentType("CARD")}
            style={[
              styles.paymentToggleOption,
              paymentType === "CARD" && styles.paymentToggleOptionActive,
            ]}
            activeOpacity={0.7}
          >
            <CreditCard
              size={18}
              color={
                paymentType === "CARD" ? Colors.main[950] : Colors.garage[500]
              }
            />
            <StyledText
              style={[
                styles.paymentToggleLabel,
                paymentType === "CARD"
                  ? styles.paymentToggleLabelActive
                  : styles.paymentToggleLabelInactive,
              ]}
            >
              Card
            </StyledText>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setPaymentType("CASH")}
            style={[
              styles.paymentToggleOption,
              paymentType === "CASH" && styles.paymentToggleOptionActive,
            ]}
            activeOpacity={0.7}
          >
            <Wallet
              size={18}
              color={
                paymentType === "CASH" ? Colors.main[950] : Colors.garage[500]
              }
            />
            <StyledText
              style={[
                styles.paymentToggleLabel,
                paymentType === "CASH"
                  ? styles.paymentToggleLabelActive
                  : styles.paymentToggleLabelInactive,
              ]}
            >
              Cash
            </StyledText>
          </TouchableOpacity>
        </View>

        {/* Payment Detail */}
        {paymentType === "CARD" ? (
          user?.paymentGatewayToken ? (
            <View style={styles.cardLinkedBox}>
              <View style={styles.cardLinkedLeft}>
                <CreditCard size={20} color={Colors.main[900]} />
                <StyledText style={styles.cardLinkedText}>
                  **** {user.paymentGatewayToken.slice(-4)}
                </StyledText>
              </View>
              <ChevronRight size={20} color={Colors.main[900]} />
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => router.push("/(profile)/Card")}
              style={styles.addCardButton}
              activeOpacity={0.7}
            >
              <StyledText style={styles.addCardText}>
                No card linked.{" "}
              </StyledText>
              <StyledText style={styles.addCardCTA}>Add a Card</StyledText>
            </TouchableOpacity>
          )
        ) : (
          <View style={styles.cashInfoBox}>
            <StyledText style={styles.cashInfoText}>
              Payment will be collected at the exit.
            </StyledText>
          </View>
        )}
      </View>

      {/* ─── 5. CTA ─── */}
      <TouchableOpacity
        style={styles.ctaButton}
        activeOpacity={0.85}
        onPress={() => {
          handleConfirmReservation({
            plateNumber,
            startTime,
            endTime,
            paymentTypeDecision: paymentType,
            isImmediate: isReservingNow,
          });
        }}
      >
        <StyledText style={styles.ctaText}>Confirm Reservation</StyledText>
        <ChevronRight size={20} color="white" />
      </TouchableOpacity>
    </BottomSheetScrollView>
  );
};

// ─────────────────────────────────────────
//  STYLES
// ─────────────────────────────────────────
const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 150,
    paddingTop: 10,
  },

  // 1. Header
  headerCard: {
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: Colors.garage[950],
    padding: 16,
    borderRadius: 16,
  },
  headerTitle: {
    fontSize: 24,
    color: "white",
    marginBottom: 4,
    fontFamily: "Titillium-Bold",
  },
  headerLocationRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  headerLocationText: {
    fontSize: 14,
    color: Colors.garage[400],
    fontFamily: "Titillium-Light",
    marginLeft: 6,
  },
  headerIconWrapper: {
    height: 48,
    width: 48,
    backgroundColor: "rgba(231, 135, 46, 0.1)", // استخدام لون صريح بدل الـ hex مع الـ opacity
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },

  // 2. Vehicle
  section: {
    marginBottom: 16,
  },
  sectionLabel: {
    color: Colors.garage[400],
    fontSize: 12,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginBottom: 12,
    fontFamily: "Titillium-Bold",
  },
  vehicleList: {
    paddingRight: 24,
  },
  vehicleItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginRight: 12, // بديل للـ gap
  },
  vehicleItemSelected: {
    backgroundColor: "rgba(31, 41, 55, 0.5)",
    borderWidth: 2,
    borderColor: Colors.main[900],
  },
  vehicleItemDefault: {
    backgroundColor: Colors.garage[950],
    borderWidth: 2,
    borderColor: "transparent",
  },
  vehiclePlate: {
    fontSize: 16,
    fontFamily: "Titillium-Bold",
    marginTop: 4,
  },
  vehiclePlateSelected: { color: "white" },
  vehiclePlateDefault: { color: Colors.garage[300] },

  // 3. Duration
  durationCard: {
    backgroundColor: Colors.garage[950],
    borderRadius: 24,
    borderWidth: 2,
    borderColor: "rgba(75, 85, 99, 0.8)",
  },
  entryRow: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(31, 41, 55, 0.5)",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  timeRowHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  timeIconWrapper: {
    padding: 8,
    backgroundColor: Colors.garage[800],
    borderRadius: 20,
    marginRight: 12,
  },
  timeLabel: {
    color: Colors.garage[100],
    fontSize: 16,
    fontFamily: "Titillium-Bold",
  },
  nowButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  nowButtonActive: {
    backgroundColor: Colors.main[900],
    borderColor: Colors.main[800],
  },
  nowButtonInactive: {
    backgroundColor: Colors.garage[800],
    borderColor: "rgba(255,255,255,0.1)",
  },
  nowButtonText: { fontSize: 12, fontFamily: "Titillium-Bold", marginLeft: 4 },
  nowButtonTextActive: { color: "white" },
  nowButtonTextInactive: { color: Colors.garage[400] },
  immediateAccessBox: {
    padding: 12,
    margin: 16,
    backgroundColor: "rgba(231, 135, 46, 0.1)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(231, 135, 46, 0.3)",
    alignItems: "center",
  },
  immediateAccessText: {
    color: Colors.main[400],
    fontFamily: "Titillium-Bold",
    fontSize: 14,
  },
  pickerWrapper: { alignItems: "flex-end", padding: 16 },
  androidPickerButton: {
    backgroundColor: Colors.garage[800],
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  androidPickerText: {
    color: Colors.garage[100],
    fontFamily: "Titillium-Bold",
    fontSize: 14,
  },
  exitRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
  },
  exitIconWrapper: {
    padding: 8,
    backgroundColor: "rgba(231, 135, 46, 0.2)",
    borderRadius: 20,
    marginRight: 12,
  },
  exitLabel: {
    color: Colors.main[400],
    fontSize: 16,
    fontFamily: "Titillium-Bold",
  },

  // 4. Payment
  paymentToggle: {
    flexDirection: "row",
    backgroundColor: Colors.garage[950],
    borderRadius: 16,
    width: "100%",
    gap: 0,
    marginBottom: 16,
    borderWidth: 2,
    borderColor: "rgba(75, 85, 99, 0.8)",
    overflow: "hidden",
  },
  paymentToggleOption: {
    width: "88%",
    paddingVertical: 16,
    borderRadius: 16,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  paymentToggleOptionActive: { backgroundColor: Colors.garage[800] },
  paymentToggleLabel: { fontFamily: "Titillium-Bold", marginLeft: 8 },
  paymentToggleLabelActive: { color: "white" },
  paymentToggleLabelInactive: { color: Colors.garage[500] },
  cardLinkedBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    backgroundColor: "rgba(231, 135, 46, 0.1)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(231, 135, 46, 0.3)",
  },
  cardLinkedLeft: { flexDirection: "row", alignItems: "center" },
  cardLinkedText: {
    color: Colors.main[100],
    fontFamily: "Titillium-Bold",
    marginLeft: 12,
  },
  addCardButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 20,
    backgroundColor: Colors.garage[950],
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.garage[700],
  },
  addCardText: { color: Colors.garage[300] },
  addCardCTA: { color: Colors.main[950], fontFamily: "Titillium-Bold" },
  cashInfoBox: {
    padding: 20,
    backgroundColor: "rgba(31, 41, 55, 0.3)",
    borderRadius: 16,
    alignItems: "center",
  },
  cashInfoText: { color: Colors.garage[500], fontSize: 12 },

  // 5. CTA
  ctaButton: {
    backgroundColor: Colors.main[900],
    paddingVertical: 16,
    borderRadius: 50,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    marginTop: 10,
  },
  ctaText: {
    color: "white",
    fontFamily: "Titillium-Bold",
    fontSize: 18,
    marginRight: 8,
  },
});
