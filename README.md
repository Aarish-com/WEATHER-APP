# Weather App

A weather app in the style of Google Weather, built with plain HTML, CSS and JavaScript. Search any city (or use your location) for current conditions, interactive hourly charts and a 3-day forecast. Data comes from the free [wttr.in](https://wttr.in) API, so there is no API key to set up.

## Features

- Big current temperature with feels-like, high/low, precipitation chance, humidity and wind
- Hourly chart with three views: temperature, precipitation and wind
- Tap a day in the 3-day forecast to see that day's hourly chart
- Sun arc showing where the sun is now, daylight length, sunrise, sunset and moon phase
- Details: pressure, visibility, UV index, cloud cover, dew point and rain now
- Switch between °C and °F (your choice is remembered)
- Use my location (📍) with browser geolocation
- Recent searches, and the last city loads automatically next time
- Background changes with the weather and with day or night at the searched place
- Search works with the Enter key, handles unknown cities and slow networks, and never inserts API text as HTML

## Run it

Open `index.html` in a browser, or publish the repo with GitHub Pages.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `style.css` | Layout and weather themes |
| `script.js` | Fetching, charts, rendering and settings |
