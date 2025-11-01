import React, { useEffect, useState, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  TouchableOpacity,
  FlatList,
  Keyboard,
} from "react-native";
import { WebView } from "react-native-webview";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import { Ionicons } from "@expo/vector-icons";

export default function MapScreen() {
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [speedLimit, setSpeedLimit] = useState(40);
  const [currentRoad, setCurrentRoad] = useState("Unknown");
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [mapUrl, setMapUrl] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [legendVisible, setLegendVisible] = useState(true);
  const mapRef = useRef<WebView>(null);

  const ORS_API_KEY = "eyJvcmciOiI1YjNjZTM1OTc4NTExMTAwMDFjZjYyNDgiLCJpZCI6ImM4MzZhMDFiZDM1NjQxYzZiYWM4ZDgwYjcwYzI2MTQyIiwiaCI6Im11cm11cjY0In0=";

  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        console.log("Permission denied");
        return;
      }

      const loc = await Location.getCurrentPositionAsync({});
      setLocation(loc);
      updateMap(loc.coords.latitude, loc.coords.longitude);
      setIsLoading(false);
      Speech.speak("Map loaded successfully");

      await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          distanceInterval: 5,
        },
        async (newLoc) => {
          const speedKmh = (newLoc.coords.speed || 0) * 3.6;
          setLocation(newLoc);
          updateMap(newLoc.coords.latitude, newLoc.coords.longitude);

          if (speedKmh > speedLimit && !isSpeaking) {
            setIsSpeaking(true);
            Speech.speak("You are exceeding the speed limit!", {
              onDone: () => setIsSpeaking(false),
            });
          }

          try {
            const address = await Location.reverseGeocodeAsync(newLoc.coords);
            if (address.length > 0 && address[0].street !== currentRoad) {
              const newRoad = address[0].street || "Unknown road";
              setCurrentRoad(newRoad);
              Speech.speak(`Entering ${newRoad}`, {
                onDone: () => setIsSpeaking(false),
              });
            }
          } catch (e) {
            console.log("Reverse geocode error:", e);
          }
        }
      );
    })();
  }, []);

  useEffect(() => {
    if (searchQuery.length < 3) {
      setSuggestions([]);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
            searchQuery
          )}&format=json&addressdetails=1&limit=5`
        );
        const data = await res.json();
        setSuggestions(data);
      } catch (err) {
        console.log("Autocomplete error:", err);
      }
    }, 500);

    return () => clearTimeout(timeout);
  }, [searchQuery]);

// map
  const updateMap = (lat: number, lon: number) => {
    const url = `https://www.openstreetmap.org/export/embed.html?bbox=${
      lon - 0.01
    },${lat - 0.01},${lon + 0.01},${lat + 0.01}&layer=mapnik&marker=${lat},${lon}`;
    setMapUrl(url);
  };

  const navigateTo = async (lat: number, lon: number, name: string) => {
    Keyboard.dismiss();
    setSuggestions([]);
    setIsLoading(true);
    if (!location) return;

    const start = `${location.coords.longitude},${location.coords.latitude}`;
    const end = `${lon},${lat}`;
    try {
      const res = await fetch(
        `https://api.openrouteservice.org/v2/directions/driving-car?api_key=${ORS_API_KEY}&start=${start}&end=${end}`
      );
      const data = await res.json();

      if (data?.features?.length > 0) {
        const route = data.features[0].geometry.coordinates;
        const polyline = route.map((c: number[]) => c.join(",")).join(" ");
        const routeUrl = `https://www.openstreetmap.org/export/embed.html?marker=${location.coords.latitude},${location.coords.longitude}&layer=mapnik&mlat=${lat}&mlon=${lon}&waypoints=${polyline}`;
        setMapUrl(routeUrl);
        Speech.speak(`Navigating to ${name}`);
        setCurrentRoad(name);
      } else {
        Speech.speak("No route found");
      }
    } catch (err) {
      console.log("Route fetch error:", err);
      Speech.speak("Error finding route");
    }
    setIsLoading(false);
  };

  if (isLoading || !location) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color="#007aff" />
      </View>
    );
  }

  return (
    <View style={styles.container}>

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.input}
          placeholder="Search road or place..."
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        <TouchableOpacity style={styles.button} onPress={Keyboard.dismiss}>
          <Ionicons name="search" size={20} color="white" />
        </TouchableOpacity>
      </View>

      {/* 🔽 Autocomplete dropdown */}
      {suggestions.length > 0 && (
        <FlatList
          style={styles.suggestions}
          data={suggestions}
          keyExtractor={(item) => item.place_id.toString()}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.suggestionItem}
              onPress={() =>
                navigateTo(parseFloat(item.lat), parseFloat(item.lon), item.display_name)
              }
            >
              <Text numberOfLines={1}>{item.display_name}</Text>
            </TouchableOpacity>
          )}
        />
      )}

      {/* 🗺️ Map WebView */}
      <WebView
        ref={mapRef}
        source={{ uri: mapUrl }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
      />

      {/* 🧭 Collapsible Legend */}
      <View style={styles.legend}>
        <TouchableOpacity
          onPress={() => setLegendVisible(!legendVisible)}
          style={styles.legendHeader}
        >
          <Text style={styles.legendTitle}>Legend</Text>
          <Ionicons
            name={legendVisible ? "chevron-down" : "chevron-up"}
            size={18}
            color="#333"
          />
        </TouchableOpacity>

        {legendVisible && (
          <View style={styles.legendContent}>
            <Text style={styles.legendText}>🚗 Speed Limit: {speedLimit} km/h</Text>
            <Text style={styles.legendText}>📍 Road: {currentRoad}</Text>
            <Text style={styles.legendText}>🧭 Live tracking enabled</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  loader: { flex: 1, justifyContent: "center", alignItems: "center" },
  webview: { flex: 1 },
  searchContainer: {
    position: "absolute",
    top: 40,
    left: 10,
    right: 10,
    flexDirection: "row",
    backgroundColor: "white",
    borderRadius: 10,
    padding: 8,
    zIndex: 10,
    elevation: 5,
  },
  input: { flex: 1, paddingHorizontal: 10, fontSize: 16 },
  button: {
    backgroundColor: "#007aff",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  suggestions: {
    position: "absolute",
    top: 90,
    left: 10,
    right: 10,
    backgroundColor: "white",
    zIndex: 20,
    elevation: 5,
    borderRadius: 10,
    maxHeight: 200,
  },
  suggestionItem: {
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  legend: {
    position: "absolute",
    bottom: 20,
    left: 10,
    right: 10,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: 10,
    elevation: 3,
    padding: 8,
  },
  legendHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  legendTitle: { fontWeight: "bold", fontSize: 16 },
  legendContent: { marginTop: 5 },
  legendText: { fontSize: 14, color: "#333", marginVertical: 2 },
});
