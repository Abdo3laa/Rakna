const appJson = require("./app.json");

module.exports = () => {
  const expo = appJson.expo;
  const android = { ...expo.android };
  const androidConfig = { ...android.config };
  const mapsApiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

  if (mapsApiKey) {
    androidConfig.googleMaps = {
      ...(androidConfig.googleMaps || {}),
      apiKey: mapsApiKey,
    };
  } else {
    delete androidConfig.googleMaps;
  }

  android.config = androidConfig;
  return { ...expo, android };
};
