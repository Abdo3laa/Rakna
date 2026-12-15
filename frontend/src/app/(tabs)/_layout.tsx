import { FontAwesome } from "@expo/vector-icons"; // تأكد من استيراد الأيقونات
import { Tabs } from "expo-router"; // تأكد من استيراد Tabs
import { Icon, Label, NativeTabs } from "expo-router/unstable-native-tabs";
import { Platform, View } from "react-native";

export default function TabLayout() {
  return Platform.select({
    ios: (
      <View className="flex-1">
        <NativeTabs
          tintColor="#E7872E"
          labelStyle={{
            color: "#525252",
          }}
        >
          <NativeTabs.Trigger name="index">
            <Label>Home</Label>
            <Icon sf="house.fill" drawable="custom_android_drawable" />
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="two">
            <Icon sf="gear" drawable="custom_settings_drawable" />
            <Label>History</Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="profile">
            <Label>Profile</Label>
            <Icon sf="person.fill" drawable="custom_android_drawable" />
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="vehicles">
            <Label>Cars</Label>
            <Icon sf="car.fill" drawable="custom_android_drawable" />
          </NativeTabs.Trigger>
        </NativeTabs>
      </View>
    ),
    default: (
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: "#E7872E",
          headerShown: false,
          tabBarStyle: {
            backgroundColor: "#000",
            height: 70,
            borderTopLeftRadius: 30,
            borderTopRightRadius: 30,
            overflow: "hidden",
            borderTopWidth: 0,
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            elevation: 0,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Home",
            tabBarIcon: ({ color }) => (
              <FontAwesome name="home" size={24} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="two"
          options={{
            title: "History",
            tabBarIcon: ({ color }) => (
              <FontAwesome name="history" size={24} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: "Profile",
            tabBarIcon: ({ color }) => (
              <FontAwesome name="user" size={24} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="vehicles"
          options={{
            title: "Cars",
            tabBarIcon: ({ color }) => (
              <FontAwesome name="car" size={24} color={color} />
            ),
          }}
        />
      </Tabs>
    ),
  });
}
