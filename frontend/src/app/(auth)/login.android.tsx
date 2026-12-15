import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import Button from "@/components/ui/buttonfg";
import DismissKeyboardView from "@/components/ui/DismissKeyboardView";
import InputFieldNaked from "@/components/ui/inputNaked";
import { StyledText } from "@/components/ui/styledText";
import { registerGoogleToken } from "@/services/registerGoogleToken";
import {
  GoogleSignin,
  statusCodes,
} from "@react-native-google-signin/google-signin";
import { Link } from "expo-router";
import { FirebaseError } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { Terminal, UserRoundKey } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { app } from "../../services/firebaseConfig";

export default function Login() {
  useEffect(() => {
    registerGoogleToken();
  }, []);

  const auth = getAuth(app);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const handleSubmitLogin = async () => {
    try {
      setLoading(true);

      setErrorMsg("");
      await signInWithEmailAndPassword(auth, email, password);
      setLoading(false);

      // no need to replace the onAuth will run the context and the layout will redirect
      // router.replace("/(tabs)");
    } catch (error: any) {
      setErrorMsg(error.message);
      setLoading(false);
      setTimeout(() => {
        setErrorMsg("");
      }, 5000);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      console.log(
        `signing out from google initiateed at ${new Date().toISOString()}`,
      );
      await GoogleSignin.signOut();
      console.log(
        `signing out from google completed at ${new Date().toISOString()}`,
      );
    } catch {
      // مفيش مشكلة لو فشلت (يعني الأساس مكنش فيه جلسة محفوظة)
    }

    setErrorMsg("");
    setLoading(true);

    try {
      console.log(`checking play services at ${new Date().toISOString()}`);
      await GoogleSignin.hasPlayServices();
      console.log(`Google sing in called at ${new Date().toISOString()}`);
      const signInResult = await GoogleSignin.signIn();
      console.log(`Google sign in completed at ${new Date().toISOString()}`);
      const idToken = signInResult.data?.idToken;
      console.log(`idToken: extracted at ${new Date().toISOString()}`);
      if (!idToken) {
        throw new Error("No ID Token found");
      }

      const credential = GoogleAuthProvider.credential(idToken);
      console.log(`signInWithCredential called at ${new Date().toISOString()}`);
      const userCredential = await signInWithCredential(auth, credential);
      console.log(
        `signInWithCredential completed at ${new Date().toISOString()}`,
      );
      const user = userCredential.user;

      console.log("Login Success:", user.email);
    } catch (err: any) {
      if (err instanceof FirebaseError) {
        const errorCode = err.code;
        if (errorCode === "auth/account-exists-with-different-credential") {
          setErrorMsg("Account has registered with different credential");
        } else {
          setErrorMsg(err.message);
        }
      } else if (err.code === statusCodes.SIGN_IN_CANCELLED) {
        setErrorMsg("Signing in was canceled");
      } else if (err.code === statusCodes.IN_PROGRESS) {
        setErrorMsg("Signing in is already in progress");
      } else {
        console.error("Unknown Error:", err);
        setErrorMsg("Unexpected Error happened");
      }
    } finally {
      setLoading(false);
      setTimeout(() => {
        setErrorMsg("");
      }, 3000);
    }
  };

  return (
    <DismissKeyboardView>
      <View className="flex-1 p-6 justify-center bg-black">
        <StyledText className="text-3xl font-titillium-bold mb-8 justify-center w-full text-center text-white">
          Smart Parking
        </StyledText>

        <View className="gap-2">
          <InputFieldNaked
            headerLabel="Email Address"
            label="Email"
            placeholder="example@gmail.com"
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              if (errorMsg) setErrorMsg("");
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            isError={
              errorMsg.toLowerCase().includes("email") ||
              errorMsg.toLowerCase().includes("user")
            }
            errorMessage={
              errorMsg.toLowerCase().includes("email") ? errorMsg : ""
            }
          />

          <InputFieldNaked
            headerLabel="Security"
            label="Password"
            placeholder="••••••••"
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              if (errorMsg) setErrorMsg("");
            }}
            secureTextEntry
            isError={errorMsg.toLowerCase().includes("password")}
            errorMessage={
              errorMsg.toLowerCase().includes("password") ? errorMsg : ""
            }
          />

          <View className="mt-4 gap-4">
            <Button
              font="Titillium_Bold"
              title={loading ? "Loading..." : "Login"}
              disabled={loading}
              onPress={handleSubmitLogin}
            />

            <Button
              Icon={UserRoundKey}
              onPress={handleGoogleLogin}
              title="Sign in with Google"
            />
          </View>

          <View className="flex-row justify-center gap-1 mt-6">
            <StyledText className="text-garage-500">
              {"Don't have an account yet?"}
            </StyledText>
            <Link href="/(auth)/signup">
              <StyledText className="text-main-900 font-titillium-bold">
                Register
              </StyledText>
            </Link>
          </View>
        </View>

        {errorMsg !== "" &&
        !errorMsg.toLowerCase().includes("email") &&
        !errorMsg.toLowerCase().includes("password") ? (
          <Alert
            icon={Terminal}
            className="mt-6 border-destructive bg-garage-950"
          >
            <AlertTitle className="text-destructive">System Error</AlertTitle>
            <AlertDescription className="text-white">
              {errorMsg}
            </AlertDescription>
          </Alert>
        ) : null}
      </View>
    </DismissKeyboardView>
  );
}
