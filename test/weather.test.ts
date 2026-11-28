import { timingSafeEqual as nodeTimingSafeEqual } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { extractToken, isAuthorized } from "../src/auth";
import { resolveLocation, type Place } from "../src/location";
import { compassDirection, describeWeatherCode } from "../src/weather-codes";
import { currentUrl, europeanAqiLabel, forecastUrl, getHistory, shapeAirQuality, shapeCurrent, shapeForecast } from "../src/weather";

const berlin: Place = {
  name: "Berlin",
  country: "Germany",
  region: "Land Berlin",
  latitude: 52.52,
  longitude: 13.41,
  timezone: "Europe/Berlin",
};

function mockFetch(body: unknown, status = 200) {
  const fn = vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("weather codes", () => {
  it("describes known and unknown codes", () => {
    expect(describeWeatherCode(0)).toBe("clear sky");
    expect(describeWeatherCode(63)).toBe("moderate rain");
    expect(describeWeatherCode(42)).toBe("unknown (code 42)");
  });

  it("turns degrees into compass labels", () => {
    expect(compassDirection(0)).toBe("N");
    expect(compassDirection(359)).toBe("N");
    expect(compassDirection(90)).toBe("E");
    expect(compassDirection(225)).toBe("SW");
    expect(compassDirection(null)).toBe(null);
  });
});

describe("auth", () => {
  // Node lacks the Workers-only crypto.subtle.timingSafeEqual; stand in with Node's own version.
  beforeAll(() => {
    (crypto.subtle as any).timingSafeEqual = (a: Uint8Array, b: Uint8Array) => nodeTimingSafeEqual(a, b);
  });

  it("reads the token from the path or the header", () => {
    expect(extractToken("/mcp/abc", null)).toBe("abc");
    expect(extractToken("/mcp", "Bearer xyz")).toBe("xyz");
    expect(extractToken("/mcp", null)).toBe("");
    expect(extractToken("/other", null)).toBe(null);
  });

  it("rejects empty, wrong or unset secrets", () => {
    expect(isAuthorized("s3cret", "s3cret")).toBe(true);
    expect(isAuthorized("s3cret", "nope")).toBe(false);
    expect(isAuthorized("s3cret", "")).toBe(false);
    expect(isAuthorized(undefined, "anything")).toBe(false);
  });
});

describe("resolveLocation", () => {
  it("uses coordinates without calling the API", async () => {
    const fetchMock = mockFetch({});
    const place = await resolveLocation({ latitude: 1, longitude: 2 });
    expect(place.latitude).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("geocodes a name", async () => {
    mockFetch({ results: [{ name: "Vilnius", country: "Lithuania", admin1: "Vilnius", latitude: 54.69, longitude: 25.28, timezone: "Europe/Vilnius" }] });
    const place = await resolveLocation({ location: "Vilnius" });
    expect(place.latitude).toBe(54.69);
    expect(place.country).toBe("Lithuania");
  });

  it("explains when nothing is found", async () => {
    mockFetch({});
    await expect(resolveLocation({ location: "Nowhereville" })).rejects.toThrow(/No place found/);
  });

  it("requires both coordinates", async () => {
    await expect(resolveLocation({ latitude: 1 })).rejects.toThrow(/both latitude and longitude/);
  });
});

describe("URLs", () => {
  it("adds imperial unit params", () => {
    const url = new URL(currentUrl(berlin, "imperial"));
    expect(url.searchParams.get("temperature_unit")).toBe("fahrenheit");
    expect(url.searchParams.get("wind_speed_unit")).toBe("mph");
    expect(url.searchParams.get("timezone")).toBe("auto");
  });

  it("only asks for hourly data when hours > 0", () => {
    expect(new URL(forecastUrl(berlin, "metric", 3, 0)).searchParams.has("hourly")).toBe(false);
    const url = new URL(forecastUrl(berlin, "metric", 3, 12));
    expect(url.searchParams.get("forecast_hours")).toBe("12");
    expect(url.searchParams.get("forecast_days")).toBe("3");
  });
});

describe("shaping", () => {
  it("shapes current weather", () => {
    const result = shapeCurrent(berlin, {
      timezone: "Europe/Berlin",
      elevation: 38,
      current_units: { temperature_2m: "°C", apparent_temperature: "°C", wind_speed_10m: "km/h" },
      current: { time: "2026-11-28T10:00", temperature_2m: 4.2, apparent_temperature: 1.1, weather_code: 3, is_day: 1, wind_speed_10m: 12, wind_direction_10m: 270 },
    });
    expect(result.temperature).toEqual({ value: 4.2, unit: "°C" });
    expect(result.feels_like.value).toBe(1.1);
    expect(result.condition).toBe("overcast");
    expect(result.wind.direction).toBe("W");
    expect(result.is_day).toBe(true);
    expect(result.location.name).toBe("Berlin, Land Berlin, Germany");
  });

  it("turns parallel daily arrays into one object per day, plus hours", () => {
    const daily = {
      time: ["2026-11-28", "2026-11-29"],
      weather_code: [61, 0],
      temperature_2m_min: [1, -2],
      temperature_2m_max: [5, 3],
      apparent_temperature_min: [-1, -5],
      apparent_temperature_max: [3, 1],
      precipitation_probability_max: [80, 5],
      precipitation_sum: [4.5, 0],
      wind_speed_10m_max: [20, 10],
      wind_gusts_10m_max: [40, 18],
      wind_direction_10m_dominant: [200, 10],
      sunrise: ["2026-11-28T07:50", "2026-11-29T07:52"],
      sunset: ["2026-11-28T15:55", "2026-11-29T15:54"],
      uv_index_max: [0.8, 1.2],
    };
    const hourly = {
      time: ["2026-11-28T10:00"],
      temperature_2m: [3],
      apparent_temperature: [0],
      relative_humidity_2m: [90],
      precipitation_probability: [70],
      precipitation: [0.4],
      weather_code: [61],
      wind_speed_10m: [15],
      wind_gusts_10m: [30],
    };
    const result: any = shapeForecast(berlin, { daily, daily_units: { temperature_2m_max: "°C" }, hourly, hourly_units: {} });
    expect(result.days).toHaveLength(2);
    expect(result.days[0].condition).toBe("slight rain");
    expect(result.days[1].temperature_max).toEqual({ value: 3, unit: "°C" });
    expect(result.days[0].wind_direction).toBe("SSW");
    expect(result.hours).toHaveLength(1);
    expect(result.hours[0].precipitation_chance.value).toBe(70);
  });

  it("labels AQI and drops missing pollen", () => {
    expect(europeanAqiLabel(15)).toBe("good");
    expect(europeanAqiLabel(75)).toBe("poor");
    const result: any = shapeAirQuality(berlin, {
      current: { time: "t", european_aqi: 30, us_aqi: 40, pm2_5: 8, birch_pollen: null, grass_pollen: 2 },
      current_units: { pm2_5: "μg/m³", grass_pollen: "grains/m³" },
    });
    expect(result.european_aqi.level).toBe("fair");
    expect(result.pollen).toEqual({ grass: { value: 2, unit: "grains/m³" } });
  });

  it("converts sunshine seconds to hours in history", async () => {
    mockFetch({
      daily: {
        time: ["2025-12-25"],
        weather_code: [71],
        temperature_2m_min: [-3],
        temperature_2m_max: [1],
        temperature_2m_mean: [-1],
        precipitation_sum: [2],
        snowfall_sum: [1.4],
        wind_speed_10m_max: [14],
        sunshine_duration: [9000],
      },
      daily_units: {},
    });
    const result = await getHistory(berlin, "metric", "2025-12-25", "2025-12-25");
    expect(result.days[0].sunshine).toEqual({ value: 2.5, unit: "h" });
  });

  it("surfaces Open-Meteo error reasons", async () => {
    mockFetch({ error: true, reason: "Parameter 'start_date' is out of range" }, 400);
    await expect(getHistory(berlin, "metric", "1800-01-01", "1800-01-02")).rejects.toThrow(/out of range/);
  });
});
