"use strict";

const API = "https://wttr.in/";
const KEYS = { unit: "weather.unit", last: "weather.last", recent: "weather.recent" };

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
  requestId: 0,
};

/* Build elements with textContent only, so API/user text is never parsed as HTML */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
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

function formatHour(t) {
  const h = Math.floor(Number(t) / 100);
  return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
}

function dayLabels(dateStr, index) {
  const d = new Date(`${dateStr}T00:00:00`);
  return {
    name: index === 0 ? "Today" : d.toLocaleDateString(undefined, { weekday: "long" }),
    date: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
  };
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

/* ---------- rendering ---------- */
function render() {
  const data = state.data;
  if (!data) return;

  const C = state.unit === "C";
  const cur = data.current_condition[0];
  const area = data.nearest_area && data.nearest_area[0];
  const name = (area && area.areaName && area.areaName[0] && area.areaName[0].value) || "Unknown place";
  const sub = [area && area.region && area.region[0] && area.region[0].value, area && area.country && area.country[0] && area.country[0].value]
    .filter(Boolean)
    .join(", ");

  const today = data.weather[0];
  const astro = (today.astronomy && today.astronomy[0]) || {};
  const nowMin = toMinutes(cur.localObsDateTime);
  const rise = toMinutes(astro.sunrise);
  const set = toMinutes(astro.sunset);
  const isDay = nowMin === null || rise === null || set === null ? true : nowMin >= rise && nowMin < set;

  document.body.dataset.theme = themeFor(cur.weatherCode);
  document.body.dataset.time = isDay ? "day" : "night";

  /* hero */
  const localTime = (cur.localObsDateTime || "").split(" ").slice(1).join(" ");
  $("placeName").textContent = name;
  $("placeSub").textContent = [sub, localTime && `Local time ${localTime}`].filter(Boolean).join(" · ");
  $("curTemp").textContent = C ? cur.temp_C : cur.temp_F;
  $("curUnit").textContent = `°${state.unit}`;
  $("curIcon").textContent = iconFor(cur.weatherCode, isDay);
  $("curDesc").textContent = (cur.weatherDesc && cur.weatherDesc[0] && cur.weatherDesc[0].value) || "";
  $("curFeels").textContent = `Feels like ${C ? cur.FeelsLikeC : cur.FeelsLikeF}°`;
  $("curRange").textContent = `High ${C ? today.maxtempC : today.maxtempF}° · Low ${C ? today.mintempC : today.mintempF}°`;

  /* hourly */
  const hourly = $("hourly");
  hourly.replaceChildren();
  const hours = today.hourly || [];
  let nowIndex = -1;
  if (nowMin !== null) {
    hours.forEach((h, i) => {
      if (Math.floor(Number(h.time) / 100) * 60 <= nowMin) nowIndex = i;
    });
  }
  hours.forEach((h, i) => {
    const hourIsDay = rise === null || set === null ? true : Math.floor(Number(h.time) / 100) * 60 >= rise && Math.floor(Number(h.time) / 100) * 60 < set;
    const item = el("div", i === nowIndex ? "hour is-now" : "hour");
    item.append(
      el("div", "h-time", i === nowIndex ? "Now" : formatHour(h.time)),
      el("div", "h-icon", iconFor(h.weatherCode, hourIsDay)),
      el("div", "h-temp", `${C ? h.tempC : h.tempF}°`),
      el("div", "h-rain", `💧 ${h.chanceofrain}%`)
    );
    hourly.appendChild(item);
  });

  /* 3-day forecast */
  const days = data.weather.slice(0, 3);
  const lows = days.map((d) => Number(C ? d.mintempC : d.mintempF));
  const highs = days.map((d) => Number(C ? d.maxtempC : d.maxtempF));
  const gMin = Math.min(...lows);
  const gMax = Math.max(...highs);
  const span = gMax - gMin || 1;

  const list = $("forecast");
  list.replaceChildren();
  days.forEach((d, i) => {
    const labels = dayLabels(d.date, i);
    const noon = (d.hourly && (d.hourly[4] || d.hourly[0])) || {};
    const rain = Math.max(0, ...(d.hourly || []).map((h) => Number(h.chanceofrain) || 0));

    const li = el("li", "day");
    const nameCell = el("div", "d-name", labels.name);
    nameCell.appendChild(el("span", "d-date", labels.date));

    const bar = el("div", "range");
    bar.setAttribute("aria-hidden", "true");
    const fill = document.createElement("i");
    const left = ((lows[i] - gMin) / span) * 100;
    const width = Math.max(((highs[i] - lows[i]) / span) * 100, 8);
    fill.style.left = `${Math.min(left, 100 - width)}%`;
    fill.style.width = `${width}%`;
    bar.appendChild(fill);

    li.append(
      nameCell,
      el("div", "d-icon", iconFor(noon.weatherCode, true)),
      el("div", "d-rain", `💧 ${rain}%`),
      el("div", "d-lo", `${lows[i]}°`),
      bar,
      el("div", "d-hi", `${highs[i]}°`)
    );
    li.setAttribute("aria-label", `${labels.name}: low ${lows[i]}, high ${highs[i]}, ${rain}% chance of rain`);
    list.appendChild(li);
  });

  /* current details */
  const stats = [
    ["Humidity", `${cur.humidity}%`],
    ["Wind", `${C ? cur.windspeedKmph + " km/h" : cur.windspeedMiles + " mph"} ${cur.winddir16Point || ""}`.trim()],
    ["Pressure", C ? `${cur.pressure} hPa` : `${cur.pressureInches} inHg`],
    ["Visibility", C ? `${cur.visibility} km` : `${cur.visibilityMiles} mi`],
    ["UV index", cur.uvIndex],
    ["Cloud cover", `${cur.cloudcover}%`],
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
