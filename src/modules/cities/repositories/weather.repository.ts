import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { appConfig } from '../../../infra/config/app.config';
import { HttpClientService } from '../../../infra/http/http-client.service';
import type { Weather } from '../cities.types';

interface ForecastResponse {
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    wind_speed_10m: number;
    weather_code: number;
  };
  daily: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[] };
}

const WMO: Record<number, string> = {
  0: 'Céu limpo', 1: 'Predominantemente limpo', 2: 'Parcialmente nublado', 3: 'Nublado',
  45: 'Neblina', 48: 'Neblina com geada', 51: 'Garoa fraca', 53: 'Garoa', 55: 'Garoa forte',
  56: 'Garoa congelante', 57: 'Garoa congelante', 61: 'Chuva fraca', 63: 'Chuva', 65: 'Chuva forte',
  66: 'Chuva congelante', 67: 'Chuva congelante', 71: 'Neve fraca', 73: 'Neve', 75: 'Neve forte',
  77: 'Grãos de neve', 80: 'Pancadas de chuva', 81: 'Pancadas de chuva', 82: 'Pancadas fortes',
  85: 'Pancadas de neve', 86: 'Pancadas de neve', 95: 'Trovoada', 96: 'Trovoada com granizo', 99: 'Trovoada com granizo',
};
const describe = (code: number) => WMO[code] ?? `Código ${code}`;

@Injectable()
export class WeatherRepository {
  constructor(
    private readonly http: HttpClientService,
    @Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>,
  ) {}

  async findCurrent(lat: number, lon: number): Promise<Weather> {
    const qs = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code',
      daily: 'temperature_2m_max,temperature_2m_min,weather_code',
      timezone: 'auto',
      forecast_days: '3',
    });
    const d = await this.http.getJson<ForecastResponse>('weather', `${this.config.upstream.weather}/forecast?${qs}`);
    return {
      observedAt: d.current.time,
      temperatureC: d.current.temperature_2m,
      feelsLikeC: d.current.apparent_temperature,
      humidityPct: d.current.relative_humidity_2m,
      windKmh: d.current.wind_speed_10m,
      condition: describe(d.current.weather_code),
      forecast: d.daily.time.map((date, i) => ({
        date,
        minC: d.daily.temperature_2m_min[i]!,
        maxC: d.daily.temperature_2m_max[i]!,
        condition: describe(d.daily.weather_code[i]!),
      })),
    };
  }
}
