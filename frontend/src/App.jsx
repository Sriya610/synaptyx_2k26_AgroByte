import { useEffect, useMemo, useRef, useState } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { Doughnut, Line } from "react-chartjs-2";
import { fetchLiveData, fetchCrops } from "./api";
import "./App.css";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
);

const MAX_POINTS = 24;
const POLL_INTERVAL_MS = 2000;
const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

function App() {
  const [selectedLocation] = useState("dynamic-location");
  const [searchLocation, setSearchLocation] = useState("");
  const [dynamicLocationName, setDynamicLocationName] = useState("");
  const [selectedCoords, setSelectedCoords] = useState(null);
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState("");
  const [searchStatus, setSearchStatus] = useState("");
  const [liveData, setLiveData] = useState(null);
  const [history, setHistory] = useState([]);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [connected, setConnected] = useState(false);
  const [crops, setCrops] = useState(["paddy"]);
  const [selectedCrop, setSelectedCrop] = useState("paddy");
  const searchInputRef = useRef(null);
  const mapDivRef = useRef(null);
  const mapRef = useRef(null);
  const circleRef = useRef(null);
  const markerRef = useRef(null);

  useEffect(() => {
    fetchCrops().then(data => setCrops(data)).catch(err => console.error("Error fetching crops:", err));
  }, []);

  const applyResolvedLocation = (location, label, viewport) => {
    const lat = typeof location.lat === "function" ? location.lat() : location.lat;
    const lng = typeof location.lng === "function" ? location.lng() : location.lng;

    setSelectedCoords({ lat, lng });
    setDynamicLocationName(label);
    setSearchLocation(label);

    if (viewport && mapRef.current) {
      mapRef.current.fitBounds(viewport);
      return;
    }

    if (mapRef.current) {
      mapRef.current.setCenter({ lat, lng });
      mapRef.current.setZoom(15);
    }
  };

  const geocodeAddress = (address) =>
    new Promise((resolve) => {
      if (!address?.trim()) {
        resolve(null);
        return;
      }
      const geocoder = new window.google.maps.Geocoder();
      geocoder.geocode({ address: address.trim() }, (results, status) => {
        if (status === "OK" && results?.[0]?.geometry?.location) {
          resolve(results[0]);
          return;
        }
        resolve(null);
      });
    });

  const findPlaceByQuery = (query) =>
    new Promise((resolve) => {
      if (!query?.trim() || !mapRef.current || !window.google.maps.places) {
        resolve(null);
        return;
      }
      const service = new window.google.maps.places.PlacesService(mapRef.current);
      service.findPlaceFromQuery(
        {
          query: query.trim(),
          fields: ["formatted_address", "geometry", "name"],
        },
        (candidates, status) => {
          if (status === "OK" && candidates?.[0]?.geometry?.location) {
            resolve(candidates[0]);
            return;
          }
          resolve(null);
        },
      );
    });

  const findLocationByOpenStreetMap = async (query) => {
    if (!query?.trim()) {
      return null;
    }

    const searchQuery = encodeURIComponent(query.trim());
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${searchQuery}`;

    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        return null;
      }

      const data = await response.json();
      const first = data?.[0];
      if (!first?.lat || !first?.lon) {
        return null;
      }

      return {
        lat: Number(first.lat),
        lng: Number(first.lon),
        label: first.display_name || query.trim(),
      };
    } catch (error) {
      console.error("OSM lookup failed:", error);
      return null;
    }
  };

  const resolveAndFocusLocation = async (rawQuery) => {
    const query = (rawQuery || "").trim();
    if (!mapsReady || !mapRef.current || !query) {
      return;
    }

    setSearchStatus("Searching location...");
    let result = await geocodeAddress(query);

    if (!result && !/\bindia\b/i.test(query)) {
      result = await geocodeAddress(`${query}, India`);
    }

    if (result) {
      applyResolvedLocation(
        result.geometry.location,
        result.formatted_address || query,
        result.geometry.viewport,
      );
      setSearchStatus("");
      return;
    }

    const placeCandidate = await findPlaceByQuery(query);
    if (placeCandidate) {
      applyResolvedLocation(
        placeCandidate.geometry.location,
        placeCandidate.formatted_address || placeCandidate.name || query,
        placeCandidate.geometry.viewport,
      );
      setSearchStatus("");
      return;
    }

    let osmCandidate = await findLocationByOpenStreetMap(query);
    if (!osmCandidate && !/\bindia\b/i.test(query)) {
      osmCandidate = await findLocationByOpenStreetMap(`${query}, India`);
    }
    if (osmCandidate) {
      applyResolvedLocation(
        { lat: osmCandidate.lat, lng: osmCandidate.lng },
        osmCandidate.label,
      );
      setSearchStatus("");
      return;
    }

    setSearchStatus(`No location found for "${query}". Try adding district/state.`);
  };

  useEffect(() => {
    if (!MAPS_API_KEY) {
      setMapsError("Google Maps key missing. Set VITE_GOOGLE_MAPS_API_KEY.");
      return;
    }

    if (window.google?.maps) {
      setMapsReady(true);
      return;
    }

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${MAPS_API_KEY}&libraries=places,geometry`;
    script.async = true;
    script.defer = true;
    script.onload = () => setMapsReady(true);
    script.onerror = () => setMapsError("Google Maps failed to load.");
    document.head.appendChild(script);

    return () => {
      script.onload = null;
      script.onerror = null;
    };
  }, []);

  useEffect(() => {
    if (!mapsReady || !mapDivRef.current || mapRef.current) {
      return;
    }

    mapRef.current = new window.google.maps.Map(mapDivRef.current, {
      center: { lat: 16.3067, lng: 80.4365 },
      zoom: 7,
      mapTypeControl: true,
      streetViewControl: false,
      fullscreenControl: false,
    });

    mapRef.current.addListener("click", (event) => {
      if (!event.latLng) {
        return;
      }
      setSearchStatus("");

      const geocoder = new window.google.maps.Geocoder();
      const lat = event.latLng.lat();
      const lng = event.latLng.lng();
      geocoder.geocode({ location: { lat, lng } }, (results, status) => {
        if (status === "OK" && results && results.length > 0) {
          applyResolvedLocation(
            results[0].geometry.location,
            results[0].formatted_address,
            results[0].geometry.viewport,
          );
        } else {
          applyResolvedLocation(event.latLng, `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        }
      });
    });
  }, [mapsReady]);

  useEffect(() => {
    if (!mapsReady || !searchInputRef.current) {
      return;
    }

    const autocomplete = new window.google.maps.places.Autocomplete(searchInputRef.current, {
      fields: ["formatted_address", "geometry", "name"],
      types: ["geocode"],
    });

    autocomplete.addListener("place_changed", () => {
      const place = autocomplete.getPlace();
      if (!place?.geometry?.location) {
        resolveAndFocusLocation(searchInputRef.current?.value || "");
        return;
      }

      setSearchStatus("");
      applyResolvedLocation(
        place.geometry.location,
        place.formatted_address || place.name || searchInputRef.current.value,
        place.geometry.viewport,
      );
    });
  }, [mapsReady]);

  useEffect(() => {
    if (!mapRef.current) {
      return;
    }
    if (!selectedCoords) {
      if (circleRef.current) circleRef.current.setMap(null);
      if (markerRef.current) markerRef.current.setMap(null);
      circleRef.current = null;
      markerRef.current = null;
      return;
    }

    // Update or create Circle
    if (!circleRef.current) {
      circleRef.current = new window.google.maps.Circle({
        map: mapRef.current,
        center: selectedCoords,
        radius: 3000,
        fillColor: "#ff4757",
        fillOpacity: 0.1,
        strokeColor: "#ff4757",
        strokeOpacity: 0.3,
        strokeWeight: 1,
        clickable: false
      });
    } else {
      circleRef.current.setCenter(selectedCoords);
    }

    // Update or create Marker
    if (!markerRef.current) {
      markerRef.current = new window.google.maps.Marker({
        map: mapRef.current,
        position: selectedCoords,
        animation: window.google.maps.Animation.DROP,
      });
    } else {
      markerRef.current.setPosition(selectedCoords);
    }
  }, [selectedCoords]);

  const handleManualSearch = (e) => {
    if (e) e.preventDefault();
    resolveAndFocusLocation(searchLocation);
  };

  useEffect(() => {
    setHistory([]);
    setLiveData(null);
    setLastUpdated(null);
  }, [selectedLocation, selectedCoords]);

  useEffect(() => {
    let mounted = true;

    const pullData = async () => {
      if (!selectedCoords) return;

      try {
        const result = await fetchLiveData(
          selectedLocation,
          selectedCoords?.lat,
          selectedCoords?.lng,
          dynamicLocationName,
          selectedCrop
        );
        if (!mounted) {
          return;
        }

        const timestamp = new Date();
        setConnected(true);
        setLiveData(result);
        setLastUpdated(timestamp);
        setHistory((prev) => {
          const next = [
            ...prev,
            {
              time: timestamp.toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              }),
              temperature: result.temperature,
              humidity: result.humidity,
              soilMoisture: result.soil_moisture,
              soilPh: result.soil_ph,
              pestLevel: result.pest_level,
              csi: result.csi,
            },
          ];
          return next.slice(-MAX_POINTS);
        });
      } catch (error) {
        if (mounted) {
          setConnected(false);
        }
        console.error("Live API error:", error);
      }
    };

    pullData();
    const interval = setInterval(pullData, POLL_INTERVAL_MS);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [dynamicLocationName, selectedCoords?.lat, selectedCoords?.lng, selectedLocation, selectedCrop]);

  const chartData = useMemo(
    () => ({
      labels: history.map((point) => point.time),
      datasets: [
        {
          label: "Temperature (C)",
          data: history.map((point) => point.temperature),
          borderColor: "#f97316",
          backgroundColor: "rgba(249, 115, 22, 0.18)",
          tension: 0.3,
        },
        {
          label: "Humidity (%)",
          data: history.map((point) => point.humidity),
          borderColor: "#2563eb",
          backgroundColor: "rgba(37, 99, 235, 0.16)",
          tension: 0.3,
        },
        {
          label: "Soil Moisture (%)",
          data: history.map((point) => point.soilMoisture),
          borderColor: "#16a34a",
          backgroundColor: "rgba(22, 163, 74, 0.15)",
          tension: 0.3,
        },
        {
          label: "Soil pH",
          data: history.map((point) => point.soilPh),
          borderColor: "#8b5cf6",
          backgroundColor: "rgba(139, 92, 246, 0.15)",
          tension: 0.3,
        },
        {
          label: "Pest Level (%)",
          data: history.map((point) => point.pestLevel * 100),
          borderColor: "#ef4444",
          backgroundColor: "rgba(239, 68, 68, 0.15)",
          tension: 0.3,
        },
      ],
    }),
    [history],
  );

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top" },
      },
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          ticks: { stepSize: 20 },
          grid: { color: "rgba(15, 23, 42, 0.08)" },
        },
        x: {
          grid: { color: "rgba(15, 23, 42, 0.06)" },
        },
      },
    }),
    [],
  );

  const statusClass = liveData?.status?.toLowerCase().replace(/\s+/g, "-") || "";
  const csiValue = liveData ? Math.min(Math.max(liveData.csi, 0), 100) : 0;
  const alertMessages = [];

  if (liveData) {
    if (csiValue >= 80) {
      alertMessages.push({
        key: "csi-critical",
        level: "critical",
        text: `Critical crop stress (${csiValue}%).`,
        action: "Action Required: Immediate flood irrigation and activate canopy cooling. Inspect for permanent wilting."
      });
    } else if (csiValue >= 60) {
      alertMessages.push({
        key: "csi-high",
        level: "warning",
        text: `High crop stress (${csiValue}%).`,
        action: "Recommendation: Schedule irrigation within 1 hour and apply organic mulch to reduce evaporation."
      });
    } else if (csiValue >= 30) {
      alertMessages.push({
        key: "csi-moderate",
        level: "warning",
        text: `Moderate crop stress (${csiValue}%).`,
        action: "Recommendation: Inspect soil moisture at root depth. Monitor trends; prepare to irrigate by evening."
      });
    }

    if (liveData.temperature >= 38) {
      alertMessages.push({
        key: "temp-high",
        level: "critical",
        text: `Extreme Heat: ${liveData.temperature} C.`,
        action: "Action Required: Deploy shade nets if possible. Avoid applying nitrogen fertilizer during this heat spike."
      });
    }
    if (liveData.humidity <= 35) {
      alertMessages.push({
        key: "humidity-low",
        level: "warning",
        text: `Low Humidity: ${liveData.humidity}%.`,
        action: "Recommendation: Increase monitoring for transpiration stress. Consider using misting systems if available."
      });
    }
    if (liveData.soil_moisture <= 30) {
      alertMessages.push({
        key: "soil-low",
        level: "critical",
        text: `Dry Soil: ${liveData.soil_moisture}%.`,
        action: "Action Required: Soil is near permanent wilting point. Initiate deep watering immediately."
      });
    }

    if (liveData.soil_ph < 5.5) {
      alertMessages.push({
        key: "ph-low",
        level: "warning",
        text: `Acidic Soil (pH: ${liveData.soil_ph}).`,
        action: "Recommendation: Apply agricultural lime or wood ash to neutralize acidity for better nutrient uptake."
      });
    } else if (liveData.soil_ph > 7.5) {
      alertMessages.push({
        key: "ph-high",
        level: "warning",
        text: `Alkaline Soil (pH: ${liveData.soil_ph}).`,
        action: "Recommendation: Apply elemental sulfur or organic compost to lower pH to optimal levels."
      });
    }

    if (liveData.pest_level >= 0.7) {
      alertMessages.push({
        key: "pest-high",
        level: "critical",
        text: `High Pest Activity: ${Math.round(liveData.pest_level * 100)}%.`,
        action: "Action Required: Economic threshold reached. Deploy pheromone traps or targeted organic bio-pesticides."
      });
    }

    if (liveData.alert) {
      alertMessages.push({
        key: "backend-alert",
        level: "critical",
        text: "System Alert:",
        action: liveData.alert.replace(/[^\x20-\x7E]/g, "").trim() || "Unusual patterns detected. Manual field inspection recommended."
      });
    }
  }

  const hasCriticalAlert = alertMessages.some((alert) => alert.level === "critical");

  const [lastAlertCount, setLastAlertCount] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const audioContextRef = useRef(null);

  const playAlarmSound = () => {
    if (isMuted) return;
    
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
    
    const ctx = audioContextRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime); // A5 note
    osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.5);

    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  };

  // Trigger alarm when new critical alerts appear
  useEffect(() => {
    const criticalCount = alertMessages.filter(a => a.level === "critical").length;
    if (criticalCount > lastAlertCount) {
      playAlarmSound();
    }
    setLastAlertCount(criticalCount);
  }, [alertMessages, isMuted]);

  const dialData = {
    labels: ["CSI", "Remaining"],
    datasets: [
      {
        data: [csiValue, 100 - csiValue],
        backgroundColor: ["#b22222", "rgba(16, 34, 26, 0.12)"],
        borderWidth: 0,
        hoverOffset: 0,
      },
    ],
  };

  const dialOptions = {
    responsive: true,
    maintainAspectRatio: false,
    rotation: -90,
    circumference: 180,
    cutout: "72%",
    plugins: {
      legend: { display: false },
      tooltip: { enabled: false },
    },
  };

  return (
    <main className={`app-shell ${hasCriticalAlert ? "screen-alert" : ""}`}>
      <header className="topbar">
        <div>
          <h1>AgriGuard AI</h1>
          <p className="subtitle">Smart Crop Stress Realtime Dashboard</p>
          <p className="subtitle location-tag">
            {liveData ? `${liveData.location_name} (${liveData.region})` : "Search for a location to start monitoring"}
          </p>
        </div>
        <div className="meta">
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.5rem" }}>
            <label className="location-control" style={{ marginBottom: 0 }}>
              Choose Crop
              <select 
                className="location-select" 
                value={selectedCrop} 
                onChange={(e) => setSelectedCrop(e.target.value)}
                style={{ marginTop: "0.15rem" }}
              >
                {crops.map(crop => (
                  <option key={crop} value={crop}>{crop.charAt(0).toUpperCase() + crop.slice(1)}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="location-control">
            Search Location
            <form className="search-row" onSubmit={handleManualSearch}>
              <input
                ref={searchInputRef}
                className="location-input"
                type="text"
                value={searchLocation}
                placeholder="Enter village, town, area..."
                onChange={(event) => setSearchLocation(event.target.value)}
              />
              <button
                type="submit"
                className="map-btn"
              >
                Go
              </button>
            </form>
          </label>
          <div className="map-status">
            {mapsError || searchStatus || "Use search or click map to set location"}
          </div>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <button 
              className="map-btn" 
              onClick={() => setIsMuted(!isMuted)}
              title={isMuted ? "Unmute Alarm" : "Mute Alarm"}
            >
              {isMuted ? "🔈 Unmute" : "🔊 Mute"}
            </button>
            <span className={`pill ${connected ? "online" : "offline"}`}>
              {connected ? "Live Connected" : "Reconnecting..."}
            </span>
          </div>
          <span className="timestamp">
            Last update:{" "}
            {lastUpdated
              ? lastUpdated.toLocaleTimeString()
              : "Waiting for first sample"}
          </span>
        </div>
      </header>

      <section className="map-card">
        <h2>Location Map</h2>
        <div ref={mapDivRef} className="map-canvas" />
      </section>

      <section className="kpi-grid">
        <article className="kpi-card">
          <div className="kpi-header">
            <svg className="kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/></svg>
            <h2>Temperature</h2>
          </div>
          <p>{liveData ? `${liveData.temperature} C` : "--"}</p>
        </article>
        <article className="kpi-card">
          <div className="kpi-header">
            <svg className="kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
            <h2>Humidity</h2>
          </div>
          <p>{liveData ? `${liveData.humidity} %` : "--"}</p>
        </article>
        <article className="kpi-card">
          <div className="kpi-header">
            <svg className="kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
            <h2>Soil Moisture</h2>
          </div>
          <p>{liveData ? `${liveData.soil_moisture} %` : "--"}</p>
        </article>
        <article className="kpi-card">
          <div className="kpi-header">
            <svg className="kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
            <h2>Soil pH</h2>
          </div>
          <p>{liveData ? liveData.soil_ph : "--"}</p>
        </article>
        <article className="kpi-card">
          <div className="kpi-header">
            <svg className="kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1"/><path d="M15 7.13v-1"/><path d="M12 20c-4.97 0-9-3.13-9-7s4.03-7 9-7 9 3.13 9 7-4.03 7-9 7Z"/><path d="M20 13h2"/><path d="M2 13h2"/><path d="m17.41 17.41 1.42 1.42"/><path d="m5.17 18.83 1.42-1.42"/><path d="m18.83 7.17-1.42 1.42"/><path d="m6.59 7.17-1.42-1.42"/></svg>
            <h2>Pest Level</h2>
          </div>
          <p>{liveData ? `${Math.round(liveData.pest_level * 100)} %` : "--"}</p>
        </article>
        <article className="kpi-card stress-card">
          <div className="kpi-header">
            <svg className="kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
            <h2>Crop Stress Index</h2>
          </div>
          <p>{liveData ? liveData.csi : "--"}</p>
          <div className="dial-wrap">
            <Doughnut data={dialData} options={dialOptions} />
            <span className="dial-value">{csiValue}%</span>
          </div>
          {liveData && <span className={`status-chip ${statusClass}`}>{liveData.status}</span>}
        </article>
      </section>

      <section className="chart-card">
        <div className="chart-header">
          <h2>Sensor Trends</h2>
          <p>Rolling window: last {MAX_POINTS} samples (2s refresh)</p>
        </div>
        <div className="chart-wrap">
          <Line options={chartOptions} data={chartData} />
        </div>
      </section>

      {alertMessages.length > 0 ? (
        <section className="alerts-stack">
          {alertMessages.map((alert) => (
            <div key={alert.key} className={`alert-banner ${alert.level}`}>
              <div>{alert.text}</div>
              {alert.action && <div style={{ fontSize: "0.9rem", marginTop: "0.3rem", fontWeight: "normal" }}><strong>Action: </strong>{alert.action}</div>}
            </div>
          ))}
        </section>
      ) : null}
    </main>
  );
}

export default App;
