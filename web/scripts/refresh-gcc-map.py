#!/usr/bin/env python3
"""Build the small GCC background map from public geographic source files."""
import argparse
import json
import math
from pathlib import Path

import osmium
from shapely.geometry import LineString

ROOT = Path(__file__).resolve().parents[1]
GCC = {"SAU", "ARE", "OMN", "QAT", "BHR", "KWT"}
NEIGHBOURS = {"IRQ", "IRN", "JOR", "YEM", "EGY", "SDN", "ERI", "DJI", "SOM", "SYR", "ISR", "PSE"}


def svg_path(coordinates):
    coords = [(round(x, 4), round(-math.degrees(math.asinh(math.tan(math.radians(y)))), 4)) for x, y in coordinates]
    return "M" + "L".join(f"{x:g},{y:g}" for x, y in coords) if coords else ""


def country_layers(file):
    layers = []
    for feature in json.loads(file.read_text())["features"]:
        props, geom = feature["properties"], feature["geometry"]
        code = props["ADM0_A3"]
        if code not in GCC | NEIGHBOURS:
            continue
        polygons = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        path = "".join(svg_path(ring) + "Z" for polygon in polygons for ring in polygon)
        layers.append({"name": props["NAME"], "gcc": code in GCC, "path": path})
    if sum(item["gcc"] for item in layers) != len(GCC):
        raise ValueError("The Natural Earth file is missing a GCC country")
    return layers


def road_layers(file):
    with osmium.io.Reader(str(file)) as reader:
        updated = reader.header().get("osmosis_replication_timestamp")
    if not updated:
        raise ValueError("The OSM extract did not include a data timestamp")
    roads = {"major": [], "primary": []}
    ways = osmium.FileProcessor(file, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(
        osmium.filter.TagFilter(("highway", "motorway"), ("highway", "trunk"), ("highway", "primary")),
    )
    for way in ways:
        coords = [(node.lon, node.lat) for node in way.nodes if node.location.valid()]
        if len(coords) < 2:
            continue
        category = "primary" if way.tags["highway"] == "primary" else "major"
        roads[category].append(svg_path(LineString(coords).simplify(0.00022, preserve_topology=False).coords))
    if not all(roads.values()):
        raise ValueError("The extract did not contain the expected GCC road classes")
    return updated, {kind: "".join(paths) for kind, paths in roads.items()}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("countries", type=Path, help="Natural Earth 1:50m country GeoJSON v5.1.2")
    cli.add_argument("roads", type=Path, help="Geofabrik GCC OpenStreetMap .osm.pbf extract")
    args = cli.parse_args()
    updated, roads = road_layers(args.roads)
    data = {"updated": updated, "countries": country_layers(args.countries), "roads": roads}
    (ROOT / "public/maps/gcc-basemap.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
