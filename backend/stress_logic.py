def calculate_stress(value, min_val, max_val):
    if min_val <= value <= max_val:
        return 0
    elif value < min_val:
        return (min_val - value) / min_val
    else:
        return (value - max_val) / max_val


def calculate_csi(data, config):

    temp_s = calculate_stress(data.temperature, *config["temp"])
    moisture_s = calculate_stress(data.soil_moisture, *config["moisture"])
    humidity_s = calculate_stress(data.humidity, *config["humidity"])
    ph_s = calculate_stress(data.soil_ph, *config["ph"])

    pest_s = data.pest_level  # 0–1 scale

    csi = (
        0.25 * temp_s +
        0.30 * moisture_s +
        0.15 * humidity_s +
        0.10 * ph_s +
        0.20 * pest_s
    ) * 100

    return round(csi, 2)


def classify_health(csi):
    if csi <= 20:
        return "Healthy"
    elif csi <= 50:
        return "Moderate Stress"
    elif csi <= 75:
        return "High Stress"
    else:
        return "Critical"