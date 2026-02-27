import axios from "axios";

const API_URL = "http://127.0.0.1:8000/api/live-data";
const LOCATION_URL = "http://127.0.0.1:8000/api/locations";

export const fetchLiveData = async (location, lat, lng, locationName, cropType) => {
  const response = await axios.get(API_URL, {
    params: {
      location,
      lat,
      lng,
      location_name: locationName,
      crop_type: cropType
    },
  });
  return response.data;
};

export const fetchCrops = async () => {
  const response = await axios.get("http://127.0.0.1:8000/api/crops");
  return response.data;
};

export const fetchLocations = async () => {
  const response = await axios.get(LOCATION_URL);
  return response.data;
};
