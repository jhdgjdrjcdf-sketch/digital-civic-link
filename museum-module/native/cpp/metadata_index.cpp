import { useCallback, useEffect, useRef, useState } from "react";
import type { LayerGroup, Map as LeafletMap } from "leaflet";

export type MapPin = {
  id: string;
  kind: "office" | "candidate";
  lat: number;
  lng: number;
  label: string;
  sub?: string;
  initials?: string;
};

/** @deprecated Kept for compatibility with older imports. */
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

/**
 * Iraq-only atlas.
 * The map remains lazily imported so Leaflet is never evaluated during SSR.
 * The country outline below is a deliberately simplified visual mask; it is
 * not a legal boundary dataset. Replace it with an approved official GeoJSON
 * if survey-grade or administrative accuracy is required.
 */
const IRAQ_BOUNDS: [[number, number], [number, number]] = [
  [29.0, 38.7],
  [37.5, 48.7],
];

const IRAQ_OUTLINE: [number, number][] = [
  [37.38, 42.78], [37.15, 43.10], [37.10, 43.55], [37.00, 44.00],
  [36.75, 44.35], [36.60, 44.85], [36.35, 45.25], [36.15, 45.70],
  [35.90, 46.10], [35.55, 46.45], [35.15, 46.70], [34.85, 47.05],
  [34.55, 47.35], [34.20, 47.60], [33.85, 47.85], [33.50, 48.15],
  [33.10, 48.55], [32.75, 48.55], [32.35, 48.25], [31.95, 47.95],
  [31.55, 47.75], [31.15, 47.55], [30.85, 47.45], [30.45, 47.35],
  [30.15, 47.25], [29.95, 46.95], [29.65, 46.75], [29.35, 46.55],
  [29.10, 46.35], [29.05, 45.95], [29.15, 45.55], [29.35, 45.15],
  [29.55, 44.75], [29.75, 44.35], [30.05, 44.05], [30.35, 43.75],
  [30.55, 43.35], [30.80, 43.05], [31.05, 42.75], [31.25, 42.35],
  [31.45, 42.00], [31.65, 41.65], [31.90, 41.35], [32.20, 41.10],
  [32.55, 40.90], [32.85, 40.65], [33.10, 40.40], [33.45, 40.20],
  [33.80, 40.05], [34.10, 39.85], [34.40, 39.65], [34.75, 39.45],
  [35.05, 39.25], [35.35, 39.10], [35.70, 38.95], [36.05, 38.85],
  [36.40, 38.80], [36.75, 38.78], [37.05, 38.90], [37.30, 39.10],
  [37.38, 39.45], [37.38, 40.00], [37.38, 40.55], [37.38, 41.10],
  [37.38, 41.65], [37.38, 42.20], [37.38, 42.78],
];

const esc = (value: string) =>
  value.replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );

const insideIraq = (lat: number, lng: number) =>
  lat >= IRAQ_BOUNDS[0][0] &&
  lat <= IRAQ_BOUNDS[1][0] &&
  lng >= IRAQ_BOUNDS[0][1] &&
  lng <= IRAQ_BOUNDS[1][1];

const CLUSTER_RADIUS = 44;

export function OfficesMap({
  pins,
  userPosition,
  selectedId,
  onSelect,
  className,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerLayerRef = useRef<LayerGroup | null>(null);
  const userLayerRef = useRef<LayerGroup | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const stateRef = useRef({ pins, selectedId, onSelect });
  const userRef = useRef(userPosition);
  const [ready, setReady] = useState(false);

  stateRef.current = { pins, selectedId, onSelect };
  userRef.current = userPosition;

  const isVisible = useCallback(() => {
    const element = containerRef.current;
    return Boolean(element && element.clientWidth > 0 && element.clientHeight > 0);
  }, []);

  const renderMarkers = useCallback(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!L || !map || !layer || !isVisible()) return;

    layer.clearLayers();

    const visiblePins = stateRef.current.pins.filter((pin) =>
      insideIraq(pin.lat, pin.lng),
    );
    const groups: { members: MapPin[]; x: number; y: number }[] = [];

    for (const pin of visiblePins) {
      const point = map.latLngToLayerPoint([pin.lat, pin.lng]);
      if (pin.id === stateRef.current.selectedId) {
        groups.push({ members: [pin], x: point.x, y: point.y });
        continue;
      }

      const nearby = groups.find(
        (group) =>
          group.members[0]?.id !== stateRef.current.selectedId &&
          Math.hypot(group.x - point.x, group.y - point.y) < CLUSTER_RADIUS,
      );

      if (nearby) nearby.members.push(pin);
      else groups.push({ members: [pin], x: point.x, y: point.y });
    }

    for (const group of groups) {
      if (group.members.length === 1) {
        const pin = group.members[0]!;
        const active = pin.id === stateRef.current.selectedId;
        const isOffice = pin.kind === "office";
        const html = isOffice
          ? `<span class="atlas-pin atlas-pin-office${active ? " is-active" : ""}" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V8l7-5 7 5v13M10 21v-5h4v5"/></svg></span>`
          : `<span class="atlas-pin atlas-pin-candidate${active ? " is-active" : ""}" aria-hidden="true">${esc(pin.initials ?? "•")}</span>`;
        const size = isOffice ? 40 : 34;

        L.marker([pin.lat, pin.lng], {
          icon: L.divIcon({
            className: "atlas-pin-shell",
            html,
            iconSize: [size, size],
            iconAnchor: isOffice ? [size / 2, size] : [size / 2, size / 2],
          }),
          zIndexOffset: active ? 1200 : isOffice ? 100 : 0,
          keyboard: true,
          title: pin.label,
        })
          .bindTooltip(
            `<strong>${esc(pin.label)}</strong>${pin.sub ? `<br><small>${esc(pin.sub)}</small>` : ""}`,
            { direction: "top", offset: [0, -size / 2] },
          )
          .on("click", () => stateRef.current.onSelect?.(pin.id))
          .addTo(layer);
      } else {
        const coordinates = group.members.map((member) =>
          L.latLng(member.lat, member.lng),
        );
        const center = L.latLngBounds(coordinates).getCenter();
        const officeCount = group.members.filter((member) => member.kind === "office").length;
        const count = group.members.length;

        L.marker(center, {
          icon: L.divIcon({
            className: "atlas-pin-shell",
            html: `<span class="atlas-cluster"><b>${count}</b><small>${officeCount ? "مكتب" : "أفراد"}</small></span>`,
            iconSize: [54, 54],
            iconAnchor: [27, 27],
          }),
          title: `${count} موقع`,
          keyboard: true,
        })
          .on("click", () => {
            const bounds = L.latLngBounds(coordinates).pad(0.35);
            map.flyToBounds(bounds, {
              duration: 0.65,
              maxZoom: 15,
              easeLinearity: 0.2,
            });
          })
          .addTo(layer);
      }
    }
  }, [isVisible]);

  useEffect(() => {
    let cancelled = false;
    let resizeObserver: ResizeObserver | undefined;

    const initialize = async () => {
      const module = await import("leaflet");
      const L = (module.default ?? module) as typeof import("leaflet");
      if (cancelled || !containerRef.current || mapRef.current) return;

      leafletRef.current = L;
      const map = L.map(containerRef.current, {
        center: [33.15, 43.75],
        zoom: 6.35,
        minZoom: 5.7,
        maxZoom: 17,
        maxBounds: L.latLngBounds(IRAQ_BOUNDS),
        maxBoundsViscosity: 1,
        zoomControl: false,
        scrollWheelZoom: true,
        attributionControl: true,
        preferCanvas: true,
        zoomAnimation: true,
        fadeAnimation: false,
        markerZoomAnimation: true,
      });

      L.control.zoom({ position: "topright" }).addTo(map);

      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 18,
          attribution: "Tiles © Esri, Maxar, Earthstar Geographics",
          keepBuffer: 2,
          updateWhenIdle: true,
          updateWhenZooming: false,
          crossOrigin: true,
        },
      ).addTo(map);

      // Darken all imagery outside the simplified Iraq silhouette.
      // The hole reveals only the Iraqi territory while retaining satellite tiles.
      const outerMask: [number, number][] = [
        [29.0, 38.7], [29.0, 48.7], [37.5, 48.7], [37.5, 38.7], [29.0, 38.7],
      ];
      L.polygon([outerMask, IRAQ_OUTLINE], {
        stroke: false,
        fill: true,
        fillColor: "#061B1A",
        fillOpacity: 0.96,
        fillRule: "evenodd",
        interactive: false,
        bubblingMouseEvents: false,
      }).addTo(map);

      markerLayerRef.current = L.layerGroup().addTo(map);
      userLayerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;

      map.on("zoomend moveend", renderMarkers);
      setReady(true);

      requestAnimationFrame(() => {
        map.invalidateSize({ animate: false });
        map.fitBounds(L.latLngBounds(IRAQ_BOUNDS), { padding: [8, 8], animate: false });
        renderMarkers();
      });

      if (typeof ResizeObserver !== "undefined" && containerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          const currentMap = mapRef.current;
          if (!currentMap || !isVisible()) return;
          currentMap.invalidateSize({ animate: false });
          renderMarkers();
        });
        resizeObserver.observe(containerRef.current);
      }
    };

    void initialize();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
      userLayerRef.current = null;
      leafletRef.current = null;
      setReady(false);
    };
  }, [isVisible, renderMarkers]);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    renderMarkers();
  }, [pins, selectedId, ready, renderMarkers]);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = userLayerRef.current;
    if (!ready || !L || !map || !layer) return;

    layer.clearLayers();
    if (!userPosition || !insideIraq(userPosition.lat, userPosition.lng)) return;

    L.circleMarker([userPosition.lat, userPosition.lng], {
      radius: 8,
      color: "#FFFFFF",
      weight: 3,
      fillColor: "#19C58B",
      fillOpacity: 1,
      bubblingMouseEvents: false,
    })
      .bindTooltip("موقعك الحالي", { direction: "top", offset: [0, -8] })
      .addTo(layer);
  }, [userPosition, ready]);

  useEffect(() => {
    const map = mapRef.current;
    const pin = stateRef.current.pins.find(
      (item) => item.id === selectedId && insideIraq(item.lat, item.lng),
    );
    if (!ready || !map || !pin) return;

    map.flyTo([pin.lat, pin.lng], Math.max(map.getZoom(), 13), {
      duration: 0.55,
      easeLinearity: 0.22,
    });
  }, [selectedId, ready]);

  const showIraq = () => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    map.flyToBounds(L.latLngBounds(IRAQ_BOUNDS), {
      padding: [8, 8],
      duration: 0.55,
    });
  };

  return (
    <div className={`atlas-map-wrapper relative ${className ?? "h-[560px] w-full"}`}>
      <div
        ref={containerRef}
        dir="ltr"
        role="application"
        aria-label="خريطة العراق للمكاتب والمرشحين"
        className="h-full w-full"
      />
      <button
        type="button"
        onClick={showIraq}
        disabled={!ready}
        aria-label="إظهار العراق بالكامل"
        title="إظهار العراق بالكامل"
        className="atlas-reset-map"
      >
        <span aria-hidden="true">⌖</span>
        <span>العراق بالكامل</span>
      </button>
    </div>
  );
}

export default OfficesMap;
