import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { resolveLocation, searchPlaces } from "./location";
import { getAirQuality, getCurrent, getForecast, getHistory } from "./weather";

function text(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

// Turns thrown errors (unknown place, Open-Meteo errors) into readable tool errors.
function safe<A>(fn: (args: A) => Promise<ReturnType<typeof text>>) {
  return async (args: A) => {
    try {
      return await fn(args);
    } catch (e) {
      return failure((e as Error).message);
    }
  };
}

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

// Shared by every weather tool: a place name OR coordinates.
const locationFields = {
  location: z
    .string()
    .optional()
    .describe('Place name, e.g. "Vilnius" or "Paris, France". Ignored when latitude and longitude are given.'),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
};
const unitsField = z
  .enum(["metric", "imperial"])
  .default("metric")
  .describe("metric = °C, km/h, mm. imperial = °F, mph, inch.");

const DAY_MS = 24 * 60 * 60 * 1000;

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "weather", version: "0.1.0" },
    {
      instructions:
        "Weather data from Open-Meteo. Pass a place name or coordinates. If a name is ambiguous (e.g. Springfield), call search_location first and then use coordinates. All times are local to the place.",
    },
  );

  server.registerTool(
    "search_location",
    {
      description: "Find places by name. Returns up to `count` matches with country, region, coordinates and time zone.",
      inputSchema: z.object({
        query: z.string().min(2),
        count: z.number().int().min(1).max(10).default(5),
      }),
    },
    safe(async (args) => {
      const places = await searchPlaces(args.query, args.count);
      return text({ results: places });
    }),
  );

  server.registerTool(
    "get_current_weather",
    {
      description:
        "Current weather at a place: condition, temperature, feels-like, humidity, dew point, wind (speed, gusts, direction), precipitation, clouds, pressure, visibility, UV index.",
      inputSchema: z.object({ ...locationFields, units: unitsField }),
    },
    safe(async (args) => {
      const place = await resolveLocation(args);
      return text(await getCurrent(place, args.units));
    }),
  );

  server.registerTool(
    "get_forecast",
    {
      description:
        "Daily forecast for up to 16 days: condition, min/max temperature and feels-like, chance and amount of precipitation, wind, sunrise/sunset, UV. Set `hours` (1-48) to also get an hourly forecast.",
      inputSchema: z.object({
        ...locationFields,
        units: unitsField,
        days: z.number().int().min(1).max(16).default(7),
        hours: z.number().int().min(0).max(48).default(0).describe("Hourly forecast for this many hours from now. 0 = none."),
      }),
    },
    safe(async (args) => {
      const place = await resolveLocation(args);
      return text(await getForecast(place, args.units, args.days, args.hours));
    }),
  );

  server.registerTool(
    "get_air_quality",
    {
      description:
        "Current air quality: European and US AQI (with level), PM2.5, PM10, ozone, NO2, SO2, CO, and pollen (Europe only, in season).",
      inputSchema: z.object({ ...locationFields }),
    },
    safe(async (args) => {
      const place = await resolveLocation(args);
      return text(await getAirQuality(place));
    }),
  );

  server.registerTool(
    "get_historical_weather",
    {
      description:
        "Past daily weather (from 1940 onwards) for a date range of up to 366 days: condition, min/max/mean temperature, precipitation, snowfall, max wind, sunshine hours. The last ~5 days may not be available yet; use get_forecast for those.",
      inputSchema: z.object({
        ...locationFields,
        units: unitsField,
        start_date: isoDay,
        end_date: isoDay,
      }),
    },
    safe(async (args) => {
      const start = Date.parse(args.start_date);
      const end = Date.parse(args.end_date);
      if (Number.isNaN(start) || Number.isNaN(end)) {
        return failure("Invalid date.");
      }
      if (end < start) {
        return failure("end_date is before start_date.");
      }
      if ((end - start) / DAY_MS > 365) {
        return failure("The range is limited to 366 days. Split it into smaller requests.");
      }
      const place = await resolveLocation(args);
      return text(await getHistory(place, args.units, args.start_date, args.end_date));
    }),
  );

  return server;
}
