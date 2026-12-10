import { norm, type Sheet, type TableLike } from "./sheets";

const fields = [
  { name: "vehicle_id", required: true, synonyms: ["vehicle", "asset_id", "device_id", "plate", "plate_number"] },
  { name: "latitude", required: true, synonyms: ["lat", "gps_latitude"] },
  { name: "longitude", required: true, synonyms: ["lon", "lng", "gps_longitude"] },
  { name: "recorded_at", required: true, synonyms: ["timestamp", "gps_time", "fix_time", "recorded_at_utc"] },
  { name: "accuracy_m", required: false, synonyms: ["horizontal_accuracy_m", "gps_accuracy_m", "accuracy_meters"] },
];

export const GPS_TABLES: TableLike[] = [{ name: "gps fixes", required: true, columns: fields }];
export const MAX_FLEET_FIXES = 1_000;
const MERCATOR_LIMIT = 85.05112878;
export interface GpsFix {
  vehicle: string;
  latitude: number;
  longitude: number;
  recordedAt: number;
  accuracy: number | null;
  source: string;
}

function decimal(text: string | null | undefined) {
  return text && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
}

function timestamp(text: string | null | undefined) {
  const parts = text?.match(/^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/i);
  if (!parts) return NaN;
  const [year, month, day, hour, minute, second = 0] = parts.slice(1, 7).map((part) => part === undefined ? 0 : Number(part));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) return NaN;
  return Date.parse(text!.replace(" ", "T"));
}

export function parseGpsSheets(sheets: Sheet[], now: number) {
  const fixes: GpsFix[] = [];
  let rejected = 0;
  let matched = 0;
  for (const sheet of sheets) {
    const headers = sheet.headers.map(norm);
    const [id, lat, lon, time, accuracy] = fields.map((field) => headers.findIndex((header) =>
      header === field.name || field.synonyms.includes(header)));
    if ([id, lat, lon, time].includes(-1)) continue;
    matched++;
    for (const row of sheet.rows) {
      const vehicle = row[id] ?? "";
      const latitude = decimal(row[lat]), longitude = decimal(row[lon]);
      const recordedAt = timestamp(row[time]);
      const reported = row[accuracy] ? decimal(row[accuracy]) : null;
      if (!vehicle || vehicle.length > 100 || !Number.isFinite(latitude) || Math.abs(latitude) > MERCATOR_LIMIT
        || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || !Number.isFinite(recordedAt)
        || recordedAt > now + 5 * 60_000 || (reported !== null && (!Number.isFinite(reported) || reported <= 0))) {
        rejected++;
        continue;
      }
      fixes.push({ vehicle, latitude, longitude, recordedAt, accuracy: reported, source: sheet.id });
    }
  }
  return { fixes, matched, rejected };
}

export function mergeGpsFixes(existing: GpsFix[], added: GpsFix[]) {
  const latest = new Map(existing.map((fix) => [fix.vehicle, fix]));
  for (const fix of added) {
    const previous = latest.get(fix.vehicle);
    if (!previous || fix.recordedAt > previous.recordedAt ||
      (fix.recordedAt === previous.recordedAt && (fix.accuracy ?? Infinity) < (previous.accuracy ?? Infinity))) {
      latest.set(fix.vehicle, fix);
    }
  }
  return [...latest.values()].sort((a, b) => a.vehicle.localeCompare(b.vehicle, undefined, { numeric: true }));
}

/** Keep the newest distinct timestamps for each vehicle. */
export function recentGpsFixes(added: GpsFix[], maxPerVehicle = 2) {
  const byVehicle = new Map<string, GpsFix[]>();
  for (const fix of added) {
    const previous = byVehicle.get(fix.vehicle) ?? [];
    const sameTime = previous.find((item) => item.recordedAt === fix.recordedAt);
    if (sameTime && (sameTime.accuracy ?? Infinity) <= (fix.accuracy ?? Infinity)) continue;
    byVehicle.set(fix.vehicle, [...previous.filter((item) => item.recordedAt !== fix.recordedAt), fix]
      .sort((a, b) => b.recordedAt - a.recordedAt).slice(0, maxPerVehicle));
  }
  return [...byVehicle.values()].flat();
}

/** Great-circle displacement divided by the interval between two recorded fixes. */
export function estimatedGpsSpeed(previous: GpsFix, latest: GpsFix) {
  const hours = (latest.recordedAt - previous.recordedAt) / 3_600_000;
  if (hours <= 0 || hours > .5) return null;
  const radians = Math.PI / 180;
  const latitude = (latest.latitude - previous.latitude) * radians;
  const longitude = (latest.longitude - previous.longitude) * radians;
  const chord = Math.sin(latitude / 2) ** 2 + Math.cos(previous.latitude * radians)
    * Math.cos(latest.latitude * radians) * Math.sin(longitude / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(Math.min(1, chord))) / hours;
}

export function mapPoint(longitude: number, latitude: number) {
  return [longitude, -Math.asinh(Math.tan(latitude * Math.PI / 180)) * 180 / Math.PI] as const;
}

/** Local Web Mercator scale. A reported GPS radius is approximate and independent of the road snapshot. */
export function accuracyRadius(meters: number, latitude: number) {
  return meters / (111_319.4908 * Math.cos(latitude * Math.PI / 180));
}
