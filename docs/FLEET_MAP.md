# Fleet Map

Open Fleet Map and upload a CSV or XLSX export. The GPS view reads the file in this browser and holds imported positions until you leave the view or reload. Use Clear fixes to remove them immediately. Up to 1,000 vehicle identifiers can be shown per view.

The columns are `vehicle_id`, `latitude`, `longitude`, `recorded_at`, and optional `accuracy_m`. Use WGS84 decimal degrees and ISO 8601 timestamps with an explicit time zone, for example `2026-12-10T08:15:00+04:00`. In Excel, keep timestamps as text so the time zone is preserved. On repeat imports, the latest valid recorded time wins for each exact vehicle identifier. At an identical timestamp, the smaller reported radius wins. An absent accuracy field displays as Not reported. Fixes 30 minutes old or older are marked Stale. The map never estimates a new vehicle position.

## Refresh the background map

The static background is an overview of GCC countries and major roads. It is suitable for locating a GPS fix in context. Local streets and turn-by-turn navigation are outside this version. The map displays the replication timestamp embedded in its published road extract as a UTC date.

- Boundaries come from [Natural Earth admin-0 country polygons, v5.1.2](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson), released to the public domain. [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/)
- Motorways, trunk roads and primary roads are derived from [Geofabrik's GCC States OpenStreetMap extract](https://download.geofabrik.de/asia/gcc-states.html). The derived road data are available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

From the repository root, download the reference files into a temporary directory and run the build script. It embeds the extract's timestamp and writes the only asset the dashboard downloads.

```sh
curl -fL https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson -o /tmp/fleet-map-countries.geojson
curl -fL https://download.geofabrik.de/asia/gcc-states/gcc-states-latest.osm.pbf -o /tmp/fleet-map-roads.osm.pbf
uv run --no-project --with osmium --with shapely python web/scripts/refresh-gcc-map.py /tmp/fleet-map-countries.geojson /tmp/fleet-map-roads.osm.pbf
```

Commit `web/public/maps/gcc-basemap.json` after checking the timestamp and reviewing the map in both themes. Normal builds use the checked-in asset.
