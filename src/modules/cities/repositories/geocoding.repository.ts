import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { appConfig } from '../../../infra/config/app.config';
import { HttpClientService } from '../../../infra/http/http-client.service';
import type { City } from '../cities.types';

interface GeocodingResponse {
  results?: {
    name: string;
    admin1?: string;
    country: string;
    country_code: string;
    latitude: number;
    longitude: number;
    timezone: string;
    population?: number;
  }[];
}

@Injectable()
export class GeocodingRepository {
  constructor(
    private readonly http: HttpClientService,
    @Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>,
  ) {}

  async findByName(name: string): Promise<City | null> {
    const qs = new URLSearchParams({ name, count: '1', language: 'pt', format: 'json' });
    const data = await this.http.getJson<GeocodingResponse>('geocoding', `${this.config.upstream.geocoding}/search?${qs}`);
    const r = data.results?.[0];
    if (!r) return null;
    return {
      name: r.name,
      state: r.admin1 ?? null,
      country: r.country,
      countryCode: r.country_code,
      latitude: r.latitude,
      longitude: r.longitude,
      timezone: r.timezone,
      population: r.population ?? null,
    };
  }
}
