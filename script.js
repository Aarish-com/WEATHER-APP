async function getWeather() {
  const city = document.getElementById("cityInput").value.trim();
  const resultDiv = document.getElementById("weatherResult");

  if (!city) {
    resultDiv.innerHTML = "Please enter a city name.";
    return;
  }

  resultDiv.innerHTML = "Loading...";

  try {
    const response = await fetch(`https://wttr.in/${city}?format=j1`);
    const data = await response.json();

    const current = data.current_condition[0];
    const temp = current.temp_C;
    const desc = current.weatherDesc[0].value;
    const humidity = current.humidity;
    const wind = current.windspeedKmph;

    resultDiv.innerHTML = `
      <h2>${city}</h2>
      <p>🌡️ Temperature: ${temp}°C</p>
      <p>☁️ Condition: ${desc}</p>
      <p>💧 Humidity: ${humidity}%</p>
      <p>💨 Wind: ${wind} km/h</p>
    `;
  } catch (error) {
    resultDiv.innerHTML = "City not found or network error.";
  }
}