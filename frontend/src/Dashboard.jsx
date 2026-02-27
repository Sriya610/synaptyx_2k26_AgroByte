import { useEffect, useState, useRef } from "react";
import SensorCharts from "./SensorCharts";

function Dashboard() {
  const [sensorData, setSensorData] = useState([]);
  const [alertInfo, setAlertInfo] = useState({ alert: false, alerts: [] });
  const [lastAlertCount, setLastAlertCount] = useState(0);
  const audioContextRef = useRef(null);

  const playAlarmSound = () => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
      }
      const ctx = audioContextRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.5);

      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.5);
    } catch (e) {
      console.warn("Audio alarm failed - user interaction may be required", e);
    }
  };

  useEffect(() => {
    const criticalCount = alertInfo.alerts?.filter(a => a.level === "critical").length || 0;
    if (criticalCount > lastAlertCount) {
      playAlarmSound();
    }
    setLastAlertCount(criticalCount);
  }, [alertInfo.alerts]);

  useEffect(() => {
    const fetchData = () => {
      fetch("http://localhost:8000/sensor-data")
        .then(res => res.json())
        .then(data => setSensorData(data))
        .catch(err => console.error("Error fetching sensor data:", err));
    };

    const checkAlerts = () => {
      fetch("http://localhost:8000/check-alert")
        .then(res => res.json())
        .then(data => setAlertInfo(data))
        .catch(err => console.error("Error checking alerts:", err));
    };

    // Fetch initially
    fetchData();
    checkAlerts();

    // Set interval to fetch every 5 seconds
    const interval = setInterval(() => {
      fetchData();
      checkAlerts();
    }, 5000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div>
      <h2>AgriGuard Monitoring Dashboard</h2>
      <div className="alerts-stack" style={{ marginBottom: "1rem" }}>
        {alertInfo.alerts && alertInfo.alerts.map((alert, index) => (
          <div key={index} className={`alert-banner ${alert.level}`}>
            <div>⚠️ {alert.message}</div>
            <div style={{ fontSize: "0.9rem", marginTop: "0.3rem", fontWeight: "normal" }}>
              {alert.recommendation}
            </div>
          </div>
        ))}
      </div>
      <SensorCharts data={sensorData} />
    </div>
  );
}

export default Dashboard;

