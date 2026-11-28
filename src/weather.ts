// Fetches data from Open-Meteo and reshapes it into small, readable objects.
// Open-Meteo returns "parallel arrays" (one array per variable); we turn them into one object per day/hour,
// and pair every number with its unit.

import { placeLabel, type Place } from "./location";
import { AIR_QUALITY_URL, ARCHIVE_URL, buildUrl, FORECAST_URL, getJson, unitParams, type Units } from "./open-meteo";
import { compassDirection, describeWeatherCode } from "./weather-codes";

export interface Measure {
  value: number | null;
  unit: string;
}

function measure(value: number | null | undefined, unit: string | undefined): Measure {
  let v: number | null = null;
  if (value !== undefined && value !== null) {
    v = value;
  }
  return { value: v, unit: unit ?? "" };
}

function locationInfo(place: Place, data: any) {
  return {
    name: placeLabel(place),
    latitude: place.latitude,
    longitude: place.longitude,
    timezone: data.timezone ?? place.timezone,
    elevation_m: data.elevation ?? null,
  };
}

// ---------- current weather ----------

const CURRENT_VARS = [
  "temperature_2m",
  "apparent_temperature",
  "relative_humidity_2m",
  "dew_point_2m",
  "is_day",
  "weather_code",
  "cloud_cover",
  "precipitation",
  "rain",
  "snowfall",
  "pressure_msl",
  "wind_speed_10m",
  "wind_gusts_10m",
  "wind_direction_10m",
  "visibility",
  "uv_index",
];

export function currentUrl(place: Place, units: Units): string {
  return buildUrl(FORECAST_URL, {
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: CURRENT_VARS.join(","),
    timezone: "auto",
    ...unitParams(units),
  });
}

export function shapeCurrent(place: Place, data: any) {
  const c = data.current;
  const u = data.current_units;
  return {
    location: locationInfo(place, data),
    time: c.time,
    condition: describeWeatherCode(c.weather_code),
    is_day: c.is_day === 1,
    temperature: measure(c.temperature_2m, u.temperature_2m),
    feels_like: measure(c.apparent_temperature, u.apparent_temperature),
    humidity: measure(c.relative_humidity_2m, u.relative_humidity_2m),
    dew_point: measure(c.dew_point_2m, u.dew_point_2m),
    cloud_cover: measure(c.cloud_cover, u.cloud_cover),
    precipitation: measure(c.precipitation, u.precipitation),
    rain: measure(c.rain, u.rain),
    snowfall: measure(c.snowfall, u.snowfall),
    pressure: measure(c.pressure_msl, u.pressure_msl),
    wind: {
      speed: measure(c.wind_speed_10m, u.wind_speed_10m),
      gusts: measure(c.wind_gusts_10m, u.wind_gusts_10m),
      direction_degrees: c.wind_direction_10m ?? null,
      direction: compassDirection(c.wind_direction_10m),
    },
    visibility: measure(c.visibility, u.visibility),
    uv_index: c.uv_index ?? null,
  };
}

export async function getCurrent(place: Place, units: Units) {
  const data = await getJson(currentUrl(place, units), 600);
  return shapeCurrent(place, data);
}

// ---------- forecast ----------

const DAILY_VARS = [
  "weather_code",
  "temperature_2m_min",
  "temperature_2m_max",
  "apparent_temperature_min",
  "apparent_temperature_max",
  "precipitation_probability_max",
  "precipitation_sum",
  "wind_speed_10m_max",
  "wind_gusts_10m_max",
  "wind_direction_10m_dominant",
  "sunrise",
  "sunset",
  "uv_index_max",
];

const HOURLY_VARS = [
  "temperature_2m",
  "apparent_temperature",
  "relative_humidity_2m",
  "precipitation_probability",
  "precipitation",
  "weather_code",
  "wind_speed_10m",
  "wind_gusts_10m",
];

export function forecastUrl(place: Place, units: Units, days: number, hours: number): string {
  const params: Record<string, string> = {
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    daily: DAILY_VARS.join(","),
    forecast_days: String(days),
    timezone: "auto",
    ...unitParams(units),
  };
  if (hours > 0) {
    params.hourly = HOURLY_VARS.join(",");
    params.forecast_hours = String(hours);
  }
  return buildUrl(FORECAST_URL, params);
}

export function shapeForecast(place: Place, data: any) {
  const d = data.daily;
  const u = data.daily_units;
  const days = [];
  for (let i = 0; i < d.time.length; i++) {
    days.push({
      date: d.time[i],
      condition: describeWeatherCode(d.weather_code[i]),
      temperature_min: measure(d.temperature_2m_min[i], u.temperature_2m_min),
      temperature_max: measure(d.temperature_2m_max[i], u.temperature_2m_max),
      feels_like_min: measure(d.apparent_temperature_min[i], u.apparent_temperature_min),
      feels_like_max: measure(d.apparent_temperature_max[i], u.apparent_temperature_max),
      precipitation_chance: measure(d.precipitation_probability_max[i], u.precipitation_probability_max),
      precipitation: measure(d.precipitation_sum[i], u.precipitation_sum),
      wind_max: measure(d.wind_speed_10m_max[i], u.wind_speed_10m_max),
      gusts_max: measure(d.wind_gusts_10m_max[i], u.wind_gusts_10m_max),
      wind_direction: compassDirection(d.wind_direction_10m_dominant[i]),
      sunrise: d.sunrise[i],
      sunset: d.sunset[i],
      uv_index_max: d.uv_index_max[i] ?? null,
    });
  }

  const result: Record<string, unknown> = {
    location: locationInfo(place, data),
    days: days,
  };

  if (data.hourly !== undefined) {
    const h = data.hourly;
    const hu = data.hourly_units;
    const hoursList = [];
    for (let i = 0; i < h.time.length; i++) {
      hoursList.push({
        time: h.time[i],
        condition: describeWeatherCode(h.weather_code[i]),
        temperature: measure(h.temperature_2m[i], hu.temperature_2m),
        feels_like: measure(h.apparent_temperature[i], hu.apparent_temperature),
        humidity: measure(h.relative_humidity_2m[i], hu.relative_humidity_2m),
        precipitation_chance: measure(h.precipitation_probability[i], hu.precipitation_probability),
        precipitation: measure(h.precipitation[i], hu.precipitation),
        wind: measure(h.wind_speed_10m[i], hu.wind_speed_10m),
        gusts: measure(h.wind_gusts_10m[i], hu.wind_gusts_10m),
      });
    }
    result.hours = hoursList;
  }
  return result;
}

export async function getForecast(place: Place, units: Units, days: number, hours: number) {
  const data = await getJson(forecastUrl(place, units, days, hours), 3600);
  return shapeForecast(place, data);
}

// ---------- air quality ----------

const AIR_VARS = ["european_aqi", "us_aqi", "pm2_5", "pm10", "ozone", "nitrogen_dioxide", "sulphur_dioxide", "carbon_monoxide"];
const POLLEN_VARS = ["alder_pollen", "birch_pollen", "grass_pollen", "mugwort_pollen", "olive_pollen", "ragweed_pollen"];

export function airQualityUrl(place: Place): string {
  return buildUrl(AIR_QUALITY_URL, {
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: AIR_VARS.concat(POLLEN_VARS).join(","),
    timezone: "auto",
  });
}

// European AQI bands: https://open-meteo.com/en/docs/air-quality-api
export function europeanAqiLabel(aqi: number | null | undefined): string | null {
  if (aqi === null || aqi === undefined) return null;
  if (aqi <= 20) return "good";
  if (aqi <= 40) return "fair";
  if (aqi <= 60) return "moderate";
  if (aqi <= 80) return "poor";
  if (aqi <= 100) return "very poor";
  return "extremely poor";
}

export function usAqiLabel(aqi: number | null | undefined): string | null {
  if (aqi === null || aqi === undefined) return null;
  if (aqi <= 50) return "good";
  if (aqi <= 100) return "moderate";
  if (aqi <= 150) return "unhealthy for sensitive groups";
  if (aqi <= 200) return "unhealthy";
  if (aqi <= 300) return "very unhealthy";
  return "hazardous";
}

export function shapeAirQuality(place: Place, data: any) {
  const c = data.current;
  const u = data.current_units;

  // Pollen is only modelled for Europe (and only in season); leave it out when there is no data.
  const pollen: Record<string, Measure> = {};
  for (const key of POLLEN_VARS) {
    const value = c[key];
    if (value !== null && value !== undefined) {
      const name = key.replace("_pollen", "");
      pollen[name] = measure(value, u[key]);
    }
  }

  const result: Record<string, unknown> = {
    location: locationInfo(place, data),
    time: c.time,
    european_aqi: { value: c.european_aqi ?? null, level: europeanAqiLabel(c.european_aqi) },
    us_aqi: { value: c.us_aqi ?? null, level: usAqiLabel(c.us_aqi) },
    pm2_5: measure(c.pm2_5, u.pm2_5),
    pm10: measure(c.pm10, u.pm10),
    ozone: measure(c.ozone, u.ozone),
    nitrogen_dioxide: measure(c.nitrogen_dioxide, u.nitrogen_dioxide),
    sulphur_dioxide: measure(c.sulphur_dioxide, u.sulphur_dioxide),
    carbon_monoxide: measure(c.carbon_monoxide, u.carbon_monoxide),
  };
  if (Object.keys(pollen).length > 0) {
    result.pollen = pollen;
  } else {
    result.pollen = "no pollen data for this place/time (only modelled for Europe, in season)";
  }
  return result;
}

export async function getAirQuality(place: Place) {
  const data = await getJson(airQualityUrl(place), 1800);
  return shapeAirQuality(place, data);
}

// ---------- historical ----------

const HISTORY_VARS = [
  "weather_code",
  "temperature_2m_min",
  "temperature_2m_max",
  "temperature_2m_mean",
  "precipitation_sum",
  "snowfall_sum",
  "wind_speed_10m_max",
  "sunshine_duration",
];

export function historyUrl(place: Place, units: Units, startDate: string, endDate: string): string {
  return buildUrl(ARCHIVE_URL, {
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    start_date: startDate,
    end_date: endDate,
    daily: HISTORY_VARS.join(","),
    timezone: "auto",
    ...unitParams(units),
  });
}

export function shapeHistory(place: Place, data: any) {
  const d = data.daily;
  const u = data.daily_units;
  const days = [];
  for (let i = 0; i < d.time.length; i++) {
    let sunshineHours: number | null = null;
    if (d.sunshine_duration[i] !== null && d.sunshine_duration[i] !== undefined) {
      // Open-Meteo gives seconds; hours are easier to read.
      sunshineHours = Math.round((d.sunshine_duration[i] / 3600) * 10) / 10;
    }
    days.push({
      date: d.time[i],
      condition: describeWeatherCode(d.weather_code[i]),
      temperature_min: measure(d.temperature_2m_min[i], u.temperature_2m_min),
      temperature_max: measure(d.temperature_2m_max[i], u.temperature_2m_max),
      temperature_mean: measure(d.temperature_2m_mean[i], u.temperature_2m_mean),
      precipitation: measure(d.precipitation_sum[i], u.precipitation_sum),
      snowfall: measure(d.snowfall_sum[i], u.snowfall_sum),
      wind_max: measure(d.wind_speed_10m_max[i], u.wind_speed_10m_max),
      sunshine: { value: sunshineHours, unit: "h" },
    });
  }
  return {
    location: locationInfo(place, data),
    days: days,
  };
}

export async function getHistory(place: Place, units: Units, startDate: string, endDate: string) {
  // Past data never changes, so it can be cached for a day.
  const data = await getJson(historyUrl(place, units, startDate, endDate), 86400);
  return shapeHistory(place, data);
}
