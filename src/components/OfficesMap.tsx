
import { useEffect, useRef } from "react";
import type {
  Map as MapLibreMap,
  GeoJSONSource,
  MapLayerMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export type MapPin = {
  id: string;
  kind: "office" | "candidate";
  lat: number;
  lng: number;
  label: string;
  sub?: string;
  initials?: string;
};

/** Kept for compatibility with older imports. */
export type OfficePin = {
  id: string;
  name: string;
  city: string;
  latitude: number;
  longitude: number;
};

type Props = {
  pins: MapPin[];
  userPosition?: { lat: number; lng: number } | null;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  className?: string;
};

const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

function createPinFeatures(pins: MapPin[]) {
  return {
    type: "FeatureCollection" as const,
    features: pins.map((pin) => ({
      type: "Feature" as const,
      id: pin.id,
      geometry: {
        type: "Point" as const,
        coordinates: [pin.lng, pin.lat] as [number, number],
      },
      properties: {
        id: pin.id,
        kind: pin.kind,
        label: pin.label,
        sub: pin.sub ?? "",
        initials: pin.initials ?? "•",
      },
    })),
  };
}

function createUserFeature(
  position?: { lat: number; lng: number } | null,
) {
  return {
    type: "FeatureCollection" as const,
    features: position
      ? [
          {
            type: "Feature" as const,
            geometry: {
              type: "Point" as const,
              coordinates: [position.lng, position.lat] as [
                number,
                number,
              ],
            },
            properties: {},
          },
        ]
      : [],
  };
}

export function OfficesMap({
  pins,
  userPosition,
  selectedId,
  onSelect,
  className,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const onSelectRef = useRef(onSelect);
  const selectedRef = useRef(selectedId);

  onSelectRef.current = onSelect;
  selectedRef.current = selectedId;

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | null = null;

    async function initializeMap() {
      const maplibre = await import("maplibre-gl");

      if (cancelled || !containerRef.current) return;

      map = new maplibre.Map({
        container: containerRef.current,
        style: MAP_STYLE,

        // Iraq starting position.
        center: [43.8, 33.2],
        zoom: 5.7,

        // 3D camera.
        pitch: 58,
        bearing: -18,

        minZoom: 4,
        maxZoom: 19,
        maxPitch: 75,

        antialias: true,
        attributionControl: true,
      });

      mapRef.current = map;

      map.addControl(
        new maplibre.NavigationControl({
          visualizePitch: true,
          showZoom: true,
          showCompass: true,
        }),
        "top-right",
      );

      map.addControl(
        new maplibre.FullscreenControl(),
        "top-right",
      );

      map.on("load", () => {
        if (cancelled || !map) return;

        // 3D terrain.
        map.addSource("terrain-dem", {
          type: "raster-dem",
          url: "https://demotiles.maplibre.org/terrain-tiles/tiles.json",
          tileSize: 256,
          encoding: "mapbox",
        });

        map.setTerrain({
          source: "terrain-dem",
          exaggeration: 1.15,
        });

        // 3D buildings.
        if (map.getSource("openmaptiles")) {
          const firstSymbolLayer = map
            .getStyle()
            .layers?.find((layer) => layer.type === "symbol")?.id;

          map.addLayer(
            {
              id: "offices-3d-buildings",
              source: "openmaptiles",
              "source-layer": "building",
              type: "fill-extrusion",
              minzoom: 13,

              filter: [
                "all",
                ["!=", ["get", "hide_3d"], true],
              ],

              paint: {
                "fill-extrusion-color": [
                  "interpolate",
                  ["linear"],
                  ["coalesce", ["get", "render_height"], 10],
                  0,
                  "#25483f",
                  30,
                  "#176B4D",
                  100,
                  "#0B1F3A",
                ],

                "fill-extrusion-height": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  13,
                  0,
                  14,
                  ["coalesce", ["get", "render_height"], 10],
                ],

                "fill-extrusion-base": [
                  "coalesce",
                  ["get", "render_min_height"],
                  0,
                ],

                "fill-extrusion-opacity": 0.88,
              },
            },
            firstSymbolLayer,
          );
        }

        // Office and candidate locations.
        map.addSource("directory-pins", {
          type: "geojson",
          data: createPinFeatures(pins),
          promoteId: "id",
          cluster: true,
          clusterRadius: 48,
          clusterMaxZoom: 13,
        });

        // Cluster circles.
        map.addLayer({
          id: "directory-clusters",
          type: "circle",
          source: "directory-pins",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#0B1F3A",
            "circle-radius": [
              "step",
              ["get", "point_count"],
              19,
              10,
              24,
              30,
              30,
            ],
            "circle-stroke-width": 3,
            "circle-stroke-color": "#35C98A",
            "circle-opacity": 0.95,
          },
        });

        // Cluster numbers.
        map.addLayer({
          id: "directory-cluster-count",
          type: "symbol",
          source: "directory-pins",
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-size": 13,
            "text-font": ["Open Sans Bold"],
          },
          paint: {
            "text-color": "#FFFFFF",
          },
        });

        // Office markers.
        map.addLayer({
          id: "office-points",
          type: "circle",
          source: "directory-pins",
          filter: [
            "all",
            ["!", ["has", "point_count"]],
            ["==", ["get", "kind"], "office"],
          ],
          paint: {
            "circle-radius": [
              "case",
              ["boolean", ["feature-state", "selected"], false],
              15,
              10,
            ],
            "circle-color": "#176B4D",
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": 3,
            "circle-opacity": 1,
          },
        });

        // Candidate markers.
        map.addLayer({
          id: "candidate-points",
          type: "circle",
          source: "directory-pins",
          filter: [
            "all",
            ["!", ["has", "point_count"]],
            ["==", ["get", "kind"], "candidate"],
          ],
          paint: {
            "circle-radius": [
              "case",
              ["boolean", ["feature-state", "selected"], false],
              14,
              9,
            ],
            "circle-color": "#D6A84F",
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": 2.5,
          },
        });

        // Marker labels.
        map.addLayer({
          id: "directory-marker-labels",
          type: "symbol",
          source: "directory-pins",
          filter: ["!", ["has", "point_count"]],
          layout: {
            "text-field": [
              "case",
              ["==", ["get", "kind"], "office"],
              "⌂",
              ["get", "initials"],
            ],
            "text-size": 11,
            "text-font": ["Open Sans Bold"],
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: {
            "text-color": "#FFFFFF",
          },
        });

        // User location source.
        map.addSource("user-location", {
          type: "geojson",
          data: createUserFeature(userPosition),
        });

        map.addLayer({
          id: "user-location-glow",
          type: "circle",
          source: "user-location",
          paint: {
            "circle-radius": 17,
            "circle-color": "#38BDF8",
            "circle-opacity": 0.2,
            "circle-blur": 0.6,
          },
        });

        map.addLayer({
          id: "user-location-dot",
          type: "circle",
          source: "user-location",
          paint: {
            "circle-radius": 6,
            "circle-color": "#38BDF8",
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": 2,
          },
        });

        // Clicking a cluster zooms into its locations.
        map.on("click", "directory-clusters", (event) => {
          const features = map!.queryRenderedFeatures(event.point, {
            layers: ["directory-clusters"],
          });

          const feature = features[0];
          if (!feature) return;

          const clusterId = feature.properties?.cluster_id;

          const source = map!.getSource(
            "directory-pins",
          ) as GeoJSONSource;

          source.getClusterExpansionZoom(
            Number(clusterId),
            (error, zoom) => {
              if (error || zoom == null || !feature.geometry) return;

              const coordinates = (
                feature.geometry as GeoJSON.Point
              ).coordinates as [number, number];

              map!.easeTo({
                center: coordinates,
                zoom,
                duration: 900,
              });
            },
          );
        });

        // Clicking an office or candidate selects it.
        const handlePinClick = (
          event: maplibre.MapLayerMouseEvent,
        ) => {
          const feature = event.features?.[0];
          const id = feature?.properties?.id;

          if (id) {
            onSelectRef.current?.(String(id));
          }
        };

        map.on("click", "office-points", handlePinClick);
        map.on("click", "candidate-points", handlePinClick);

        // Cursor feedback.
        const interactiveLayers = [
          "directory-clusters",
          "office-points",
          "candidate-points",
        ];

        interactiveLayers.forEach((layerId) => {
          map!.on("mouseenter", layerId, () => {
            map!.getCanvas().style.cursor = "pointer";
          });

          map!.on("mouseleave", layerId, () => {
            map!.getCanvas().style.cursor = "";
          });
        });

        // Initial camera framing.
        if (pins.length > 0) {
          const bounds = new maplibre.LngLatBounds();

          pins.forEach((pin) => {
            bounds.extend([pin.lng, pin.lat]);
          });

          if (!bounds.isEmpty()) {
            map!.fitBounds(bounds, {
              padding: 80,
              maxZoom: 11,
              duration: 1200,
            });
          }
        }
      });
    }

    void initializeMap();

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
    };
    // Map initialization happens once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update office and candidate data.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const source = map.getSource(
      "directory-pins",
    ) as GeoJSONSource | undefined;

    source?.setData(createPinFeatures(pins));
  }, [pins]);

  // Update the selected marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const previous = map.getFeatureState({
      source: "directory-pins",
      id: selectedRef.current ?? "",
    });

    if (selectedRef.current) {
      map.setFeatureState(
        {
          source: "directory-pins",
          id: selectedRef.current,
        },
        { selected: false },
      );
    }

    if (selectedId) {
      map.setFeatureState(
        {
          source: "directory-pins",
          id: selectedId,
        },
        { selected: true },
      );

      const pin = pins.find((item) => item.id === selectedId);

      if (pin) {
        map.flyTo({
          center: [pin.lng, pin.lat],
          zoom: Math.max(map.getZoom(), 13),
          pitch: 62,
          bearing: -20,
          duration: 1200,
          essential: true,
        });
      }
    }

    void previous;
   const coordinates = (
  feature.geometry as GeoJSON.Point
).coordinates as [number, number]; 
  }, [selectedId, pins]);

  // Update the user's location.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const source = map.getSource(
      "user-location",
    ) as GeoJSONSource | undefined;

    source?.setData(createUserFeature(userPosition));
  }, [userPosition]);

  return (
    <div
      ref={containerRef}
      dir="ltr"
      role="application"
      aria-label="3D map of offices and candidates"
      className={
        className ??
        "h-[520px] min-h-[380px] w-full overflow-hidden"
      }
      style={{
        background:
          "linear-gradient(135deg, #071A2D 0%, #0B1F3A 55%, #123D35 100%)",
      }}
    />
  );
}

export default OfficesMap;
