# Fleet Map

Open Fleet Map and upload a CSV or XLSX export. Signed-in team members save the latest two distinct fixes per vehicle to the selected fleet team. Other members see them on the same map when they sign in, with a refresh on focus and every 15 seconds. Up to 1,000 vehicles can be stored per team. Visitors can still view files in browser memory. Choose **Start GPS simulation** to watch three synthetic vehicles around Riyadh. They report new fixes every two seconds while the simulation runs. Pause or exit at any time. Simulated fixes stay in browser memory and never enter team records.

Select a vehicle and choose **Replay last movement** to fit both fixes in view and animate between them. The dashed line represents the gap between recorded coordinates. Fresh imports update the markers automatically. A parked vehicle, a lone fix, and a tracker without new data cannot provide additional movement. Reduced-motion mode shows the line without animation.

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

Use **Follow Vehicle** to keep the camera centred on the selected vehicle as new fixes arrive. Zoom controls stay available. Panning, returning to GCC view, or playing back a fix turns follow off.

The recent route displays up to 12 fixes per vehicle collected in the current view. The team database still keeps its two latest fixes per vehicle, which seed the route on a fresh visit. Speed is estimated in km/h from straight-line displacement and elapsed time between the latest two fixes, up to 30 minutes apart.

### Saved route history

Sign in, select the fleet team and import GPS exports. FleetOps saves every valid timestamped position from new team imports. In **Saved route history**, choose a vehicle and a UTC date, then load the route. Play, pause or drag the position slider. Playback advances one recorded fix at a time and does not reproduce the original elapsed time. The speed estimate uses the original timestamps. Team access applies across devices. The archive starts with the two fixes per vehicle available at rollout. To recover older positions, re-import the original exports. Simulated positions and signed-out imports stay in the browser.
