import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { appConfig } from '../../../infra/config/app.config';
import { HttpClientService } from '../../../infra/http/http-client.service';
import type { AirQuality } from '../cities.types';

interface AirQualityResponse {
  current: { us_aqi: number; european_aqi: number; pm10: number; pm2_5: number };
}

function level(usAqi: number): string {
  if (usAqi <= 50) return 'Boa';
  if (usAqi <= 100) return 'Moderada';
  if (usAqi <= 150) return 'Ruim para grupos sensíveis';
  if (usAqi <= 200) return 'Ruim';
  if (usAqi <= 300) return 'Muito ruim';
  return 'Perigosa';
}

@Injectable()
export class AirQualityRepository {
  constructor(
    private readonly http: HttpClientService,
    @Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>,
  ) {}

  async findCurrent(lat: number, lon: number): Promise<AirQuality> {
    const qs = new URLSearchParams({ latitude: lat.toFixed(2), longitude: lon.toFixed(2), current: 'us_aqi,european_aqi,pm10,pm2_5' });
    const { current: c } = await this.http.getJson<AirQualityResponse>('air-quality', `${this.config.upstream.airQuality}/air-quality?${qs}`);
    return { usAqi: c.us_aqi, europeanAqi: c.european_aqi, pm10: c.pm10, pm2_5: c.pm2_5, level: level(c.us_aqi) };
  }
}
