Object.assign(APP, {
  _dotIcon(color, size) {
    const s = size || 22;
    return L.divIcon({
      html: `<div style="background:${color};width:${s}px;height:${s}px;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.3)"></div>`,
      iconSize: [s, s],
      iconAnchor: [s / 2, s / 2],
      className: ''
    });
  },

  _driverIcon(color, size) {
    const s = size || 30;
    const fs = Math.round(s * 0.6);
    return L.divIcon({
      html: `<div style="background:${color};width:${s}px;height:${s}px;border-radius:50%;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
        <span class="material-symbols-outlined" style="color:#fff;font-size:${fs}px;line-height:1;">two_wheeler</span>
      </div>`,
      iconSize: [s, s],
      iconAnchor: [s / 2, s / 2],
      className: ''
    });
  },

  _createMap(elId, center, zoom) {
    const map = L.map(elId, {
      center,
      zoom,
      zoomControl: window.innerWidth >= 768,
      attributionControl: false
    });
    L.tileLayer(this.MAP.TILE_URL, { maxZoom: this.MAP.MAX_ZOOM }).addTo(map);
    return map;
  },

  _drawRoutePolyline(map, coords) {
    return L.polyline(coords, { color: this.MAP.COLORS.route, weight: 5, opacity: 0.8 }).addTo(map);
  },

  _haversine(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const rad = d => d * Math.PI / 180;
    const dLat = rad(lat2 - lat1);
    const dLng = rad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  },

  _smoothMarker(marker, lat, lng) {
    if (!marker) return;
    const to = L.latLng(lat, lng);
    const from = marker.getLatLng();
    const dist = from.distanceTo(to);

    if (marker._atukyAnim) { cancelAnimationFrame(marker._atukyAnim); marker._atukyAnim = null; }

    if (dist < 0.5 || dist > 600) {
      marker.setLatLng(to);
      return;
    }

    const fromLat = from.lat;
    const fromLng = from.lng;
    const start = performance.now();
    const dur = Math.max(250, Math.min(800, dist / 15));
    const step = now => {
      const t = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      marker.setLatLng([fromLat + (lat - fromLat) * e, fromLng + (lng - fromLng) * e]);
      if (t < 1) {
        marker._atukyAnim = requestAnimationFrame(step);
      } else {
        marker._atukyAnim = null;
        marker.setLatLng(to);
      }
    };
    marker._atukyAnim = requestAnimationFrame(step);
  },

  _keepMarkerInView(map, lat, lng) {
    if (!map) return;
    const bounds = map.getBounds().pad(-0.25);
    if (!bounds.contains([lat, lng])) {
      map.panTo([lat, lng], { animate: true, duration: 0.6 });
    }
  },

  _polylineLength(coords) {
    let d = 0;
    for (let i = 1; i < coords.length; i++) {
      if (coords[i].distanceTo) d += coords[i].distanceTo(coords[i - 1]);
    }
    return d;
  }
});
