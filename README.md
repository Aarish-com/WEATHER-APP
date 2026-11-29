# Weather App

A lightweight weather app built with plain HTML, CSS and JavaScript. Search any city (or use your location) to see current conditions, an hour-by-hour outlook and a 3-day forecast. Data comes from the free [wttr.in](https://wttr.in) API, so there is no API key to set up.

## Features

- Current temperature, feels-like, humidity, wind, pressure, visibility, UV index, cloud cover, sunrise and sunset
- Hour-by-hour outlook for today and a 3-day forecast with temperature range bars and rain chance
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
| `script.js` | Fetching, rendering and settings |
