from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import random
import time
from datetime import datetime
from crop_config import CROP_CONFIG
from stress_logic import calculate_csi, classify_health

import threading

app = FastAPI(title="AgriGuard CSI API")

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class CropInput(BaseModel):
    crop_type: str
    temperature: float
    soil_moisture: float
    humidity: float
    soil_ph: float
    pest_level: float

# Mock sensor data history
sensor_history = []

def generate_mock_data():
    while True:
        # Generate some random data
        new_data = {
            "time": datetime.now().strftime("%H:%M:%S"),
            "temperature": round(random.uniform(20, 35), 2),
            "humidity": round(random.uniform(50, 90), 2),
            "soil_moisture": round(random.uniform(30, 80), 2),
            "soil_ph": round(random.uniform(5.5, 7.5), 2),
            "pest_level": round(random.uniform(0, 1), 2)
        }
        sensor_history.append(new_data)
        if len(sensor_history) > 20:
            sensor_history.pop(0)
        time.sleep(5)

# Start background thread
thread = threading.Thread(target=generate_mock_data, daemon=True)
thread.start()

# For demo purposes, we'll initialize with some data if it's empty
if not sensor_history:
    for i in range(10):
        sensor_history.append({
            "time": datetime.now().strftime("%H:%M:%S"),
            "temperature": round(random.uniform(20, 35), 2),
            "humidity": round(random.uniform(50, 90), 2),
            "soil_moisture": round(random.uniform(30, 80), 2),
            "soil_ph": round(random.uniform(5.5, 7.5), 2),
            "pest_level": round(random.uniform(0, 1), 2)
        })

@app.get("/sensor-data")
def get_sensor_data():
    # In a real app, this would be updated by a background thread or real sensor
    # For simplicity, we'll add one new point each time it's called if history is short
    new_data = {
        "time": datetime.now().strftime("%H:%M:%S"),
        "temperature": round(random.uniform(20, 35), 2),
        "humidity": round(random.uniform(50, 90), 2),
        "soil_moisture": round(random.uniform(30, 80), 2),
        "soil_ph": round(random.uniform(5.5, 7.5), 2),
        "pest_level": round(random.uniform(0, 1), 2)
    }
    sensor_history.append(new_data)
    if len(sensor_history) > 20:
        sensor_history.pop(0)
    return sensor_history

@app.get("/check-alert")
def check_alert():
    if not sensor_history:
        return {"alert": False, "alerts": []}
    
    last_data = sensor_history[-1]
    alerts = []

    if last_data["pest_level"] > 0.7:
        alerts.append({
            "level": "critical",
            "message": f"High Pest Activity: {int(last_data['pest_level']*100)}%",
            "recommendation": "Deploy pheromone traps or organic bio-pesticides immediately."
        })
    
    if last_data["soil_moisture"] < 35:
        alerts.append({
            "level": "critical",
            "message": f"Critical Soil Moisture: {last_data['soil_moisture']}%",
            "recommendation": "Soil is extremely dry. Initiate deep watering immediately."
        })
    elif last_data["soil_moisture"] < 50:
        alerts.append({
            "level": "warning",
            "message": f"Low Soil Moisture: {last_data['soil_moisture']}%",
            "recommendation": "Moisture levels dropping. Schedule irrigation for the next cycle."
        })

    if last_data["temperature"] > 35:
        alerts.append({
            "level": "warning",
            "message": f"Heat Stress: {last_data['temperature']}°C",
            "recommendation": "High temperatures detected. Monitor for wilting and consider canopy cooling."
        })
    elif last_data["temperature"] < 12:
        alerts.append({
            "level": "warning",
            "message": f"Cold Stress: {last_data['temperature']}°C",
            "recommendation": "Low temperatures can slow growth. Protect sensitive seedlings if applicable."
        })

    if last_data["humidity"] > 85:
        alerts.append({
            "level": "warning",
            "message": f"High Fungal Risk: {last_data['humidity']}% Humidity",
            "recommendation": "High humidity favors fungal growth. Ensure proper field aeration."
        })

    if last_data["soil_ph"] < 5.5:
        alerts.append({
            "level": "warning",
            "message": f"High Soil Acidity (pH {last_data['soil_ph']})",
            "recommendation": "Apply agricultural lime to improve nutrient availability."
        })
    elif last_data["soil_ph"] > 7.8:
        alerts.append({
            "level": "warning",
            "message": f"High Soil Alkalinity (pH {last_data['soil_ph']})",
            "recommendation": "Apply gypsum or organic compost to balance soil pH."
        })

    return {
        "alert": len(alerts) > 0,
        "alerts": alerts
    }

@app.get("/api/crops")
def get_crops():
    return list(CROP_CONFIG.keys())

@app.get("/api/locations")
def get_locations():
    return [
        {"id": "loc1", "name": "Andhra Pradesh - Guntur", "lat": 16.3067, "lng": 80.4365},
        {"id": "loc2", "name": "Punjab - Ludhiana", "lat": 30.9010, "lng": 75.8573},
        {"id": "loc3", "name": "Maharashtra - Nashik", "lat": 19.9975, "lng": 73.7898},
    ]

@app.get("/api/live-data")
def get_live_data(
    location: str = "loc1", 
    lat: float = None, 
    lng: float = None, 
    location_name: str = None,
    crop_type: str = "paddy"
):
    # Always generate a new point to keep the history moving
    new_data = {
        "time": datetime.now().strftime("%H:%M:%S"),
        "temperature": round(random.uniform(20, 35), 2),
        "humidity": round(random.uniform(50, 90), 2),
        "soil_moisture": round(random.uniform(30, 80), 2),
        "soil_ph": round(random.uniform(5.5, 7.5), 2),
        "pest_level": round(random.uniform(0, 1), 2)
    }
    sensor_history.append(new_data)
    if len(sensor_history) > 24:
        sensor_history.pop(0)
    
    data = new_data

    # Calculate CSI for the selected crop
    from crop_config import CROP_CONFIG
    from stress_logic import calculate_csi, classify_health
    
    # Use selected crop or fallback to paddy
    target_crop = crop_type if crop_type in CROP_CONFIG else "paddy"
    config = CROP_CONFIG[target_crop]
    
    class MockData:
        def __init__(self, d):
            self.temperature = d["temperature"]
            self.soil_moisture = d["soil_moisture"]
            self.humidity = d["humidity"]
            self.soil_ph = d["soil_ph"]
            self.pest_level = d["pest_level"]
            
    csi = calculate_csi(MockData(data), config)
    status = classify_health(csi)

    return {
        "location_name": location_name or "Active Field",
        "region": "Monitoring Zone",
        "crop": target_crop,
        "temperature": data["temperature"],
        "humidity": data["humidity"],
        "soil_moisture": data["soil_moisture"],
        "soil_ph": data["soil_ph"],
        "pest_level": data["pest_level"],
        "csi": csi,
        "status": status,
        "alert": "Pest activity detected!" if data["pest_level"] > 0.7 else None
    }

@app.post("/api/predict")
def predict(data: CropInput):

    if data.crop_type not in CROP_CONFIG:
        return {"error": "Unsupported crop type"}

    config = CROP_CONFIG[data.crop_type]

    csi = calculate_csi(data, config)
    health = classify_health(csi)

    return {
        "crop": data.crop_type,
        "CSI": csi,
        "Health_Status": health
    }