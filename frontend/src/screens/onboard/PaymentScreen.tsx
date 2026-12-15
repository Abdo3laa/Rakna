import Button from "@/components/ui/buttonfg";
import { StyledText } from "@/components/ui/styledText";
import Colors from "@/constants/Colors";
import { AxiosAPI } from "@/services/axiosApi";
import {
  initPaymentSheet,
  presentPaymentSheet,
} from "@stripe/stripe-react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { CreditCard } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import Toast from "react-native-toast-message";

export default function PaymentStep() {
  const [isLoading, setIsLoading] = useState(false);
  const queryClient = useQueryClient();
  const router = useRouter();

  const submitDataToBackend = async (skipPayment: boolean) => {
    setIsLoading(true);
    try {
      if (!skipPayment) {
        // 1. مسار إضافة البطاقة (Stripe Flow)
        const { data: stripeData } = await AxiosAPI.post(
          "client/users/setup-intent",
        );
        const clientSecret = stripeData.clientSecret;

        const { error: initError } = await initPaymentSheet({
          setupIntentClientSecret: clientSecret,
          merchantDisplayName: "Smart Parking System",
          appearance: {
            colors: { background: Colors.garage[700] },
            shapes: { borderRadius: 12 },
          },
        });

        if (initError)
          throw new Error(`Stripe Init Error: ${initError.message}`);

        const { error: presentError } = await presentPaymentSheet();

        // هندلة حالة الإلغاء (لو المستخدم قفل شاشة Stripe)
        if (presentError) {
          if (presentError.code === "Canceled") {
            Toast.show({
              type: "info",
              text1: "ملاحظة",
              text2:
                "تم إلغاء إضافة البطاقة. يمكنك المحاولة مرة أخرى أو التخطي.",
            });
            return; // بنوقف الفانكشن هنا عشان ميكملش توجيه للـ tabs
          } else {
            throw new Error(`Stripe Error: ${presentError.message}`);
          }
        }

        // رسالة النجاح في حالة إضافة البطاقة
        Toast.show({
          type: "success",
          text1: "Welcome Aboard! 🎉",
          text2: "تم إنشاء حسابك وحفظ البطاقة بنجاح.",
        });
      } else {
        // 2. مسار التخطي (Skip Flow)
        Toast.show({
          type: "success",
          text1: "Welcome Aboard! 🎉",
          text2: "تم إنشاء حسابك. يمكنك إضافة بطاقة لاحقاً.",
        });
      }

      // 3. الخطوات المشتركة للنجاح (تحديث البيانات والتوجيه)
      // await queryClient.invalidateQueries({ queryKey: ["UserData"] });
      router.replace("/(tabs)");
    } catch (error: any) {
      console.error(error.response?.data || error.message);
      const backendErrorMessage =
        error.response?.data?.message ||
        error.message ||
        "حدث خطأ أثناء العملية.";

      Toast.show({
        type: "error",
        text1: "Oops! Something went wrong ⚠️",
        text2: backendErrorMessage,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View className="flex-1 bg-black px-5 pt-10 justify-center">
      <View className="mb-8 text-center items-center">
        <CreditCard size={60} color="#E7872E" className="mb-4" />
        <StyledText className="text-3xl font-titillium-bold text-main-900">
          Payment Method
        </StyledText>
        <StyledText className="text-garage-500 mt-2 text-center">
          Add a payment method now or skip and add later (3/3)
        </StyledText>
      </View>

      {/* تم تهميش زرار تسجيل الخروج، يفضل مسحه في البروداكشن أو إضافته بشكل مخفي للمطورين */}
      {/* <Button title='Sign out (Dev Only)' onPress={async () => {
                await auth.signOut();
            }} /> 
            */}

      {isLoading ? (
        <ActivityIndicator size="large" color="#E7872E" />
      ) : (
        <View className="mt-8 gap-4 w-full">
          <Button
            title="Add a card"
            theme="primary"
            onPress={() => submitDataToBackend(false)} // false = لا تتخطى الدفع
          />
          <Button
            title="Skip"
            theme="primary_dullNbg"
            onPress={() => submitDataToBackend(true)} // true = تخطى الدفع
          />
        </View>
      )}
    </View>
  );
}
