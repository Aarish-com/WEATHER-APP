"use strict";

const API = "https://wttr.in/";
const KEYS = { unit: "weather.unit", last: "weather.last", recent: "weather.recent" };
const SVG_NS = "http://www.w3.org/2000/svg";

const $ = (id) => document.getElementById(id);

/* localStorage can throw (private mode, blocked storage) so every access is guarded */
const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  },
};

const state = {
  data: null,
  unit: store.get(KEYS.unit, "C") === "F" ? "F" : "C",
  chart: "temp", // temp | rain | wind
  day: 0, // 0..2, which forecast day the chart shows
  view: null, // values derived from the current data (see buildView)
  requestId: 0,
};

/* Build elements with textContent only, so API/user text is never parsed as HTML */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svg(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs || {})) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

/* ---------- weather code helpers (wttr.in / WorldWeatherOnline codes) ---------- */
const CODES = {
  storm: [200, 386, 389, 392, 395],
  snow: [179, 182, 185, 227, 230, 281, 284, 311, 314, 317, 320, 323, 326, 329, 332, 335, 338, 350, 362, 365, 368, 371, 374, 377],
  rain: [176, 263, 266, 293, 296, 299, 302, 305, 308, 353, 356, 359],
  fog: [143, 248, 260],
  cloudy: [119, 122],
};

function themeFor(code) {
  const c = Number(code);
  for (const [name, list] of Object.entries(CODES)) {
    if (list.includes(c)) return name;
  }
  return "clear";
}

function iconFor(code, isDay) {
  const c = Number(code);
  if (c === 113) return isDay ? "☀️" : "🌙";
  if (c === 116) return isDay ? "⛅" : "☁️";
  if (CODES.cloudy.includes(c)) return "☁️";
  if (CODES.fog.includes(c)) return "🌫️";
  if (CODES.storm.includes(c)) return "⛈️";
  if ([176, 263, 266, 293, 296, 353].includes(c)) return isDay ? "🌦️" : "🌧️";
  if (CODES.rain.includes(c)) return "🌧️";
  if ([179, 227, 230, 323, 326, 329, 332, 335, 338, 368, 371].includes(c)) return "❄️";
  if (CODES.snow.includes(c)) return "🌨️";
  return isDay ? "🌤️" : "🌙";
}

/* ---------- time helpers ---------- */
function toMinutes(text) {
  const m = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(text || "");
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return h * 60 + Number(m[2]);
}

function hourOf(t) {
  return Math.floor(Number(t) / 100);
}

function formatHour(t) {
  const h = hourOf(t);
  return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
}

function dayLabels(dateStr, index) {
  const d = new Date(`${dateStr}T00:00:00`);
  return {
    name: index === 0 ? "Today" : d.toLocaleDateString(undefined, { weekday: "long" }),
    date: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
  };
}

function isDaylight(minutes, rise, set) {
  if (minutes === null || rise === null || set === null) return true;
  return minutes >= rise && minutes < set;
}

/* ---------- status + recent searches ---------- */
function setStatus(message, type) {
  const node = $("status");
  node.textContent = message;
  if (type) node.dataset.type = type;
  else delete node.dataset.type;
}

function getRecent() {
  const list = store.get(KEYS.recent, []);
  return Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, 6) : [];
}

function renderRecent() {
  const box = $("recent");
  box.replaceChildren();
  for (const name of getRecent()) {
    const b = el("button", "", name);
    b.type = "button";
    b.addEventListener("click", () => {
      $("cityInput").value = name;
      load(name);
    });
    box.appendChild(b);
  }
}

function remember(name) {
  const list = [name, ...getRecent().filter((n) => n.toLowerCase() !== name.toLowerCase())].slice(0, 6);
  store.set(KEYS.recent, list);
  store.set(KEYS.last, name);
  renderRecent();
}

/* ---------- derived values ---------- */
function buildView(data) {
  const cur = data.current_condition[0];
  const today = data.weather[0];
  const astro = (today.astronomy && today.astronomy[0]) || {};
  const nowMin = toMinutes(cur.localObsDateTime);
  const rise = toMinutes(astro.sunrise);
  const set = toMinutes(astro.sunset);
  const hours = today.hourly || [];

  let nowIndex = -1;
  if (nowMin !== null) {
    hours.forEach((h, i) => {
      if (hourOf(h.time) * 60 <= nowMin) nowIndex = i;
    });
  }
  return { cur, today, astro, nowMin, rise, set, isDay: isDaylight(nowMin, rise, set), nowIndex };
}

/* ---------- hero ---------- */
function renderHero() {
  const { cur, today, isDay, nowIndex } = state.view;
  const data = state.data;
  const C = state.unit === "C";
  const area = data.nearest_area && data.nearest_area[0];
  const name = (area && area.areaName && area.areaName[0] && area.areaName[0].value) || "Unknown place";
  const region = area && area.region && area.region[0] && area.region[0].value;
  const country = area && area.country && area.country[0] && area.country[0].value;
  const localTime = (cur.localObsDateTime || "").split(" ").slice(1).join(" ");

  document.body.dataset.theme = themeFor(cur.weatherCode);
  document.body.dataset.time = isDay ? "day" : "night";

  $("placeName").textContent = name;
  $("placeSub").textContent = [[region, country].filter(Boolean).join(", "), localTime && `Updated ${localTime}`].filter(Boolean).join(" · ");
  $("curTemp").textContent = C ? cur.temp_C : cur.temp_F;
  $("curUnit").textContent = `°${state.unit}`;
  $("curIcon").textContent = iconFor(cur.weatherCode, isDay);
  $("curDesc").textContent = (cur.weatherDesc && cur.weatherDesc[0] && cur.weatherDesc[0].value) || "";
  $("curFeels").textContent = `Feels like ${C ? cur.FeelsLikeC : cur.FeelsLikeF}°`;
  $("curRange").textContent = `High ${C ? today.maxtempC : today.maxtempF}° · Low ${C ? today.mintempC : today.mintempF}°`;

  const slot = (today.hourly || [])[nowIndex];
  const wind = C ? `${cur.windspeedKmph} km/h` : `${cur.windspeedMiles} mph`;
  const parts = [];
  if (slot) parts.push(`Precipitation: ${slot.chanceofrain}%`);
  parts.push(`Humidity: ${cur.humidity}%`, `Wind: ${wind}`);
  $("curSummary").textContent = parts.join("   ");
}

/* ---------- hourly chart (temperature / precipitation / wind) ---------- */
function smoothPath(points) {
  if (points.length < 2) return "";
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function renderChart() {
  const C = state.unit === "C";
  const kind = state.chart;
  const day = state.data.weather[state.day];
  const hours = day.hourly || [];
  const astro = (day.astronomy && day.astronomy[0]) || {};
  const rise = toMinutes(astro.sunrise);
  const set = toMinutes(astro.sunset);
  const labels = dayLabels(day.date, state.day);
  const wrap = $("chartWrap");
  wrap.replaceChildren();
  $("chartTitle").textContent = `${labels.name}, hour by hour`;

  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.chart === kind)));
  if (!hours.length) return;

  const values = hours.map((h) => {
    if (kind === "rain") return Number(h.chanceofrain) || 0;
    if (kind === "wind") return Number(C ? h.windspeedKmph : h.windspeedMiles) || 0;
    return Number(C ? h.tempC : h.tempF);
  });
  const fmt = (n) => (kind === "rain" ? `${n}%` : kind === "temp" ? `${n}°` : String(n));

  const W = 720;
  const H = 250;
  const padX = 44;
  const top = 92;
  const bottom = 196;
  const step = (W - padX * 2) / Math.max(hours.length - 1, 1);
  const xs = hours.map((_, i) => padX + i * step);

  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (kind === "rain") { lo = 0; hi = 100; }
  if (kind === "wind") lo = Math.min(lo, 0);
  const span = hi - lo || 1;
  const ys = values.map((v) => bottom - ((v - lo) / span) * (bottom - top));

  const chart = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart-svg", role: "img" });
  chart.setAttribute(
    "aria-label",
    `${kind === "temp" ? "Temperature" : kind === "rain" ? "Chance of precipitation" : "Wind speed"} for ${labels.name}: ` +
      hours.map((h, i) => `${formatHour(h.time)} ${fmt(values[i])}`).join(", ")
  );

  chart.appendChild(svg("line", { x1: padX - 20, y1: bottom + 14, x2: W - padX + 20, y2: bottom + 14, class: "c-base" }));
  if (kind === "wind") chart.appendChild(svg("text", { x: padX - 20, y: 12, class: "c-unit" }, C ? "km/h" : "mph"));

  if (kind === "rain") {
    values.forEach((v, i) => {
      const h = Math.max(((v - lo) / span) * (bottom - top), 3);
      chart.appendChild(svg("rect", { x: xs[i] - 14, y: bottom + 14 - h, width: 28, height: h, rx: 6, class: "c-bar" }));
      chart.appendChild(svg("text", { x: xs[i], y: bottom + 14 - h - 8, "text-anchor": "middle", class: "c-val" }, fmt(v)));
    });
  } else {
    const points = xs.map((x, i) => ({ x, y: ys[i] }));
    const line = smoothPath(points);
    if (kind === "temp") {
      chart.appendChild(svg("path", { d: `${line} L ${xs[xs.length - 1]} ${bottom + 14} L ${xs[0]} ${bottom + 14} Z`, class: "c-area" }));
    }
    chart.appendChild(svg("path", { d: line, class: "c-line" }));
    points.forEach((p, i) => {
      chart.appendChild(svg("circle", { cx: p.x, cy: p.y, r: 4, class: "c-dot" }));
      chart.appendChild(svg("text", { x: p.x, y: p.y - 12, "text-anchor": "middle", class: "c-val" }, fmt(values[i])));
    });
  }

  /* icons on top, hours below */
  hours.forEach((h, i) => {
    const day_ = isDaylight(hourOf(h.time) * 60, rise, set);
    chart.appendChild(svg("text", { x: xs[i], y: 30, "text-anchor": "middle", class: "c-icon" }, iconFor(h.weatherCode, day_)));
    chart.appendChild(svg("text", { x: xs[i], y: bottom + 36, "text-anchor": "middle", class: "c-time" }, formatHour(h.time)));
  });

  /* "now" marker on today's chart */
  if (state.day === 0 && state.view.nowIndex >= 0) {
    const x = xs[state.view.nowIndex];
    chart.appendChild(svg("line", { x1: x, y1: 46, x2: x, y2: bottom + 14, class: "c-now" }));
    chart.appendChild(svg("text", { x, y: 62, "text-anchor": "middle", class: "c-unit" }, "Now"));
  }

  wrap.appendChild(chart);
}

/* ---------- 3-day tiles ---------- */
function renderDays() {
  const C = state.unit === "C";
  const list = $("forecast");
  list.replaceChildren();

  state.data.weather.slice(0, 3).forEach((d, i) => {
    const labels = dayLabels(d.date, i);
    const noon = (d.hourly && (d.hourly[4] || d.hourly[0])) || {};
    const rain = Math.max(0, ...(d.hourly || []).map((h) => Number(h.chanceofrain) || 0));
    const hi = C ? d.maxtempC : d.maxtempF;
    const lo = C ? d.mintempC : d.mintempF;

    const tile = el("button", "day");
    tile.type = "button";
    tile.setAttribute("role", "tab");
    tile.setAttribute("aria-selected", String(i === state.day));
    tile.setAttribute("aria-label", `${labels.name}, ${labels.date}: high ${hi}, low ${lo}, ${rain}% chance of rain. Show hourly chart.`);
    tile.append(
      el("span", "d-name", labels.name),
      el("span", "d-date", labels.date),
      el("span", "d-icon", iconFor(noon.weatherCode, true)),
      el("span", "d-hi", `${hi}°`),
      el("span", "d-lo", `${lo}°`),
      el("span", "d-rain", `💧 ${rain}%`)
    );
    tile.addEventListener("click", () => {
      state.day = i;
      renderChart();
      renderDays();
    });
    list.appendChild(tile);
  });
}

/* ---------- sun arc + moon ---------- */
function renderSun() {
  const { astro, nowMin, rise, set, isDay } = state.view;
  const box = $("sun");
  box.replaceChildren();
  if (!astro.sunrise || !astro.sunset) return;

  const cx = 150;
  const base = 104;
  const r = 90;
  const chart = svg("svg", { viewBox: "0 0 300 142", class: "sun-svg", role: "img" });
  chart.setAttribute("aria-label", `Sunrise ${astro.sunrise}, sunset ${astro.sunset}`);

  chart.appendChild(svg("line", { x1: 20, y1: base, x2: 280, y2: base, class: "sun-horizon" }));
  chart.appendChild(svg("path", { d: `M ${cx - r} ${base} A ${r} ${r} 0 0 1 ${cx + r} ${base}`, class: "sun-arc" }));

  if (isDay && rise !== null && set !== null && nowMin !== null && set > rise) {
    const p = Math.min(Math.max((nowMin - rise) / (set - rise), 0), 1);
    const x = cx + r * Math.cos(Math.PI * (1 - p));
    const y = base - r * Math.sin(Math.PI * p);
    chart.appendChild(svg("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: 8, class: "sun-dot" }));
  }

  chart.appendChild(svg("text", { x: cx - r, y: 120, "text-anchor": "middle", class: "s-label" }, "Sunrise"));
  chart.appendChild(svg("text", { x: cx - r, y: 135, "text-anchor": "middle", class: "s-time" }, astro.sunrise));
  chart.appendChild(svg("text", { x: cx + r, y: 120, "text-anchor": "middle", class: "s-label" }, "Sunset"));
  chart.appendChild(svg("text", { x: cx + r, y: 135, "text-anchor": "middle", class: "s-time" }, astro.sunset));

  if (rise !== null && set !== null && set > rise) {
    const len = set - rise;
    chart.appendChild(svg("text", { x: cx, y: 92, "text-anchor": "middle", class: "s-mid" }, `${Math.floor(len / 60)}h ${len % 60}m of daylight`));
  }
  box.appendChild(chart);

  if (astro.moon_phase) {
    const lit = astro.moon_illumination ? `, ${astro.moon_illumination}% lit` : "";
    box.appendChild(el("p", "moon", `Moon: ${astro.moon_phase}${lit}`));
  }
}

/* ---------- current details ---------- */
function renderStats() {
  const { cur, today, astro, nowIndex } = state.view;
  const C = state.unit === "C";
  const slot = (today.hourly || [])[nowIndex] || {};
  const dew = C ? slot.DewPointC : slot.DewPointF;

  const stats = [
    ["Humidity", `${cur.humidity}%`],
    ["Wind", `${C ? cur.windspeedKmph + " km/h" : cur.windspeedMiles + " mph"} ${cur.winddir16Point || ""}`.trim()],
    ["Pressure", C ? `${cur.pressure} hPa` : `${cur.pressureInches} inHg`],
    ["Visibility", C ? `${cur.visibility} km` : `${cur.visibilityMiles} mi`],
    ["UV index", cur.uvIndex],
    ["Cloud cover", `${cur.cloudcover}%`],
    ["Dew point", dew !== undefined ? `${dew}°` : ""],
    ["Rain now", C ? `${cur.precipMM} mm` : `${cur.precipInches} in`],
    ["Sunrise", astro.sunrise],
    ["Sunset", astro.sunset],
  ];
  const grid = $("stats");
  grid.replaceChildren();
  for (const [label, value] of stats) {
    if (value === undefined || value === "") continue;
    const box = el("div", "stat");
    box.append(el("dt", "", label), el("dd", "", String(value)));
    grid.appendChild(box);
  }
}

function render() {
  if (!state.data) return;
  state.view = buildView(state.data);
  if (state.day >= state.data.weather.length) state.day = 0;
  renderHero();
  renderChart();
  renderDays();
  renderSun();
  renderStats();
  $("weather").hidden = false;
}

/* ---------- data loading ---------- */
async function load(query) {
  const id = ++state.requestId;
  setStatus("Loading weather…");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    // keep commas readable so "lat,lon" works, encode everything else
    const path = encodeURIComponent(query).replace(/%2C/gi, ",");
    const response = await fetch(`${API}${path}?format=j1`, { signal: controller.signal });
    if (!response.ok) throw new Error("not-found");

    const data = await response.json();
    if (id !== state.requestId) return; // a newer search replaced this one
    if (!data || !data.current_condition || !data.current_condition.length || !data.weather || !data.weather.length) {
      throw new Error("not-found");
    }

    state.data = data;
    state.day = 0;
    render();
    setStatus("");

    const area = data.nearest_area && data.nearest_area[0];
    const resolved = area && area.areaName && area.areaName[0] && area.areaName[0].value;
    remember(resolved || query);
  } catch (err) {
    if (id !== state.requestId) return;
    if (err.name === "AbortError") {
      setStatus("The request timed out. Check your connection and try again.", "error");
    } else if (err.message === "not-found" || err instanceof SyntaxError) {
      setStatus(`Couldn't find “${query}”. Check the spelling or try a nearby city.`, "error");
    } else {
      setStatus("Couldn't reach the weather service. Check your connection and try again.", "error");
    }
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- events ---------- */
$("searchForm").addEventListener("submit", (event) => {
  event.preventDefault(); // also makes the Enter key work
  const query = $("cityInput").value.trim();
  if (!query) {
    setStatus("Enter a city name to search.", "error");
    return;
  }
  load(query);
});

$("locBtn").addEventListener("click", () => {
  if (!navigator.geolocation) {
    setStatus("Your browser doesn't support location. Search for a city instead.", "error");
    return;
  }
  setStatus("Finding your location…");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude } = pos.coords;
      $("cityInput").value = "";
      load(`${latitude.toFixed(4)},${longitude.toFixed(4)}`);
    },
    () => setStatus("Location access was blocked. Allow it in your browser, or search for a city.", "error"),
    { timeout: 10000, maximumAge: 300000 }
  );
});

document.querySelectorAll(".unit").forEach((button) => {
  button.addEventListener("click", () => {
    state.unit = button.dataset.unit === "F" ? "F" : "C";
    store.set(KEYS.unit, state.unit);
    syncUnitButtons();
    render();
  });
});

document.querySelectorAll(".tabs button").forEach((button) => {
  button.addEventListener("click", () => {
    state.chart = button.dataset.chart;
    if (state.data) renderChart();
  });
});

function syncUnitButtons() {
  document.querySelectorAll(".unit").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === state.unit)));
}

/* ---------- start ---------- */
syncUnitButtons();
renderRecent();
const last = store.get(KEYS.last, null);
if (typeof last === "string" && last) {
  $("cityInput").value = last;
  load(last);
} else {
  setStatus("Search for a city, or tap 📍 to use your location.");
}
