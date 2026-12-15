import { View, ActivityIndicator } from 'react-native';
import { useState } from 'react';
import { AxiosAPI } from '@/services/axiosApi';
import { StyledText } from '@/components/ui/styledText';
import Button from '@/components/ui/buttonfg';
import { CreditCard } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { initPaymentSheet, presentPaymentSheet } from '@stripe/stripe-react-native';
import Colors from '@/constants/Colors'; // تأكد إن ده المسار الصح عندك

export function AddPaymentScreen() {
    const [isLoading, setIsLoading] = useState(false);
    const queryClient = useQueryClient();
    const router = useRouter();

    const handleAddCardSubmit = async () => {
        setIsLoading(true);
        try {
            // 1. جلب الـ Client Secret من الباك إند
            const { data: stripeData } = await AxiosAPI.post('client/users/setup-intent');
            const clientSecret = stripeData.clientSecret;

            // 2. تهيئة شاشة الدفع
            const { error: initError } = await initPaymentSheet({
                setupIntentClientSecret: clientSecret,
                merchantDisplayName: 'Smart Parking System',
                appearance: {
                    colors: { background: Colors.garage[700] },
                }
            });

            if (initError) throw new Error(`Stripe Init Error: ${initError.message}`);

            // 3. عرض شاشة الدفع للمستخدم
            const { error: presentError } = await presentPaymentSheet();

            // 4. هندلة الإلغاء أو الأخطاء
            if (presentError) {
                if (presentError.code === 'Canceled') {
                    // لو قفل الشاشة من غير ما يضيف، مش محتاجين نطلع Error، بنوقف العملية بس
                    return;
                } else {
                    throw new Error(`Stripe Error: ${presentError.message}`);
                }
            }

            // 5. تحديث البيانات في الكاش (عشان المودال يشوف الكارت الجديد)
            await queryClient.invalidateQueries({ queryKey: ["UserData"] });
            // افترضت إن الـ hook بتاع useCards بيستخدم الـ key ده، لو مختلف عدله
            await queryClient.invalidateQueries({ queryKey: ["cards"] });

            // 6. النهاية السعيدة
            Toast.show({
                type: 'success',
                text1: 'Card Added 🎉',
                text2: 'Your card has been added successfully'
            });

            // 7. الرجوع للشاشة السابقة (البروفايل أو الإعدادات)
            if (router.canGoBack()) {
                router.back();
            } else {
                router.replace('/(tabs)');
            }

        } catch (error: any) {
            console.error(error.response?.data || error.message);
            const backendErrorMessage = error.response?.data?.message || error.message || "حدث خطأ أثناء إضافة البطاقة.";

            Toast.show({
                type: 'error',
                text1: 'Oops! Something went wrong ⚠️',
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
                <StyledText className="text-3xl font-titillium-bold text-main-900">Payment Method</StyledText>
                <StyledText className="text-garage-500 mt-2 text-center">
                    Add a secure payment method
                </StyledText>
            </View>

            {isLoading ? (
                <ActivityIndicator size="large" color="#E7872E" />
            ) : (
                <View className="mt-8 gap-4 w-full">
                    <Button
                        title="Add a card"
                        theme="primary"
                        onPress={handleAddCardSubmit}
                    />
                </View>
            )}
        </View>
    );
}