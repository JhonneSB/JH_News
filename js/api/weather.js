export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Método não permitido" });
  }

  try {
    const url =
      "https://api.open-meteo.com/v1/forecast" +
      "?latitude=-26.8242" +
      "&longitude=-49.2710" +
      "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code" +
      "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
      "&timezone=America%2FSao_Paulo" +
      "&forecast_days=1";

    const response = await fetch(url, {
      signal: AbortSignal.timeout(7000)
    });

    if (!response.ok) throw new Error("weather unavailable");

    return res.status(200).json(await response.json());
  } catch {
    return res.status(502).json({
      error: "Previsão indisponível no momento"
    });
  }
}