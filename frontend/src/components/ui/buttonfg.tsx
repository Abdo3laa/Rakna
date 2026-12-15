import { LucideIcon } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import {
    colors,
    fonts,
    iconSizes,
    sizes,
    textSizes,
} from "../../constants/reusables";

const variants = {
  primary: "bg-main-900",
  primary_orangeDark: "bg-main-950 border-[3px] border-garage-800",
  primary_shine: "bg-main-700",
  primary_white: "bg-garage-50",
  primary_whiteB: "bg-garage-50 border-[3px] border-garage-800",
  primary_dull: "bg-garage-800",
  primary_cool: "bg-transparent border-[1px] border-main-900",
  primary_orangeLight: "bg-main-950 border-[3px] border-garage-800",
  primary_dullNbg: "bg-transparent border-[1px] border-garage-700",
  primary_sharpSilver: "bg-transparent border-[3px] border-garage-400",
  primary_black: "bg-black border-[1px] border-garage-800",
};

const variantText: Record<keyof typeof variants, string> = {
  primary: "text-garage-50",
  primary_orangeDark: "text-garage-50",
  primary_shine: "text-garage-50",
  primary_white: "text-garage-900",
  primary_whiteB: "text-garage-900",
  primary_dull: "text-garage-500",
  primary_cool: "text-main-900",
  primary_orangeLight: "text-garage-50",
  primary_dullNbg: "text-garage-50",
  primary_sharpSilver: "text-garage-50",
  primary_black: "text-garage-700",
};

const variantIconColor: Record<keyof typeof variants, string> = {
  primary: colors.garage[50], // text-garage-50
  primary_orangeDark: colors.garage[50], // text-garage-50
  primary_shine: colors.garage[50], // text-garage-50
  primary_white: colors.garage[900], // text-garage-900
  primary_whiteB: colors.garage[900], // text-garage-900
  primary_dull: colors.garage[500], // text-garage-500
  primary_cool: colors.main[900], // text-main-900
  primary_orangeLight: colors.garage[50], // text-garage-50
  primary_dullNbg: colors.garage[50], // text-garage-50
  primary_sharpSilver: colors.garage[50], // text-garage-50
  primary_black: colors.garage[700], // text-garage-700
};

interface BaseButtonProps {
  theme?: keyof typeof variants;
  size?: keyof typeof sizes;
  font?: keyof typeof fonts;
  IconDi?: "left" | "right";
  onPress?: () => void;
  children?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

type ButtonProps = BaseButtonProps &
  (
    | { title: string; Icon?: LucideIcon } // حالة النص إلزامي والأيقونة اختيارية
    | { Icon?: LucideIcon; title?: string } // حالة الأيقونة إلزامية والنص اختياري
  );
export default function Button({
  title,
  theme = "primary",
  size = "md",
  font = "Titillium_Bold", // تأكد إن هذا الكي موجود في fonts.ts
  Icon,
  IconDi = "left",
  className,
  disabled = false,
  children,
  onPress,
  ...props
}: ButtonProps) {
  // تصحيح: الـ font-family في NativeWind لازم يكون ثابت
  // التأكد من استدعاء الخط بشكل صحيح
  const fontFamilyClass = `font-${fonts[font] || "Titillium_Bold"}`;

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      // تحسين للـ Feedback على الأندرويد
      android_ripple={{ color: "rgba(255,255,255,0.2)", borderless: false }}
      className={`w-full max-w-[500px] mx-auto rounded-xl ${variants[theme]} ${sizes[size]} 
        justify-center flex-row gap-2 items-center opacity-${disabled ? "50" : "100"} 
        ${className}`}
      {...props}
    >
      {/* Container للـ Icon عشان نضمن توزيع الـ layout */}
      {Icon && IconDi === "left" && (
        <View>
          <Icon size={iconSizes[size]} color={variantIconColor[theme]} />
        </View>
      )}

      {title && (
        <Text
          // استخدام الـ font-family بشكل مباشر وواضح
          className={`${variantText[theme]} ${textSizes[size]} ${fontFamilyClass} text-center`}
        >
          {disabled ? "Disabled" : title}
        </Text>
      )}

      {children}

      {Icon && IconDi === "right" && (
        <View>
          <Icon size={iconSizes[size]} color={variantIconColor[theme]} />
        </View>
      )}
    </Pressable>
  );
}
