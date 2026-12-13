export interface City {
  name: string;
  state: string | null;
  country: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  timezone: string;
  population: number | null;
}

export interface Weather {
  observedAt: string;
  temperatureC: number;
  feelsLikeC: number;
  humidityPct: number;
  windKmh: number;
  condition: string;
  forecast: { date: string; minC: number; maxC: number; condition: string }[];
}

export interface AirQuality {
  usAqi: number;
  europeanAqi: number;
  pm10: number;
  pm2_5: number;
  level: string;
}

export interface CityDashboard {
  city: City;
  weather: Weather | null;
  airQuality: AirQuality | null;
  degraded: string[];
}
