import { Injectable, NotFoundException } from '@nestjs/common';
import { CacheService } from '../../../infra/redis/cache.service';
import type { AirQuality, City, CityDashboard, Weather } from '../cities.types';
import { AirQualityRepository } from '../repositories/air-quality.repository';
import { GeocodingRepository } from '../repositories/geocoding.repository';
import { WeatherRepository } from '../repositories/weather.repository';

@Injectable()
export class CitiesService {
  constructor(
    private readonly cache: CacheService,
    private readonly geocoding: GeocodingRepository,
    private readonly weather: WeatherRepository,
    private readonly airQuality: AirQualityRepository,
  ) {}

  async getDashboard(name: string): Promise<CityDashboard> {
    const city = await this.getCity(name);
    const [weather, airQuality] = await Promise.allSettled([
      this.getWeather(city.latitude, city.longitude),
      this.getAirQuality(city.latitude, city.longitude),
    ]);
    const degraded: string[] = [];
    if (weather.status === 'rejected') degraded.push('weather');
    if (airQuality.status === 'rejected') degraded.push('airQuality');
    return {
      city,
      weather: weather.status === 'fulfilled' ? weather.value : null,
      airQuality: airQuality.status === 'fulfilled' ? airQuality.value : null,
      degraded,
    };
  }

  private async getCity(name: string): Promise<City> {
    const city = await this.cache.getOrSet('city', this.cache.keys.city(name), () =>
      this.geocoding.findByName(name),
    );
    if (!city) throw new NotFoundException({ error: 'not_found', message: `Cidade "${name}" não encontrada` });
    return city;
  }

  private getWeather(lat: number, lon: number): Promise<Weather> {
    return this.cache.getOrSet('weather', this.cache.keys.weather(lat, lon), () =>
      this.weather.findCurrent(lat, lon),
    );
  }

  private getAirQuality(lat: number, lon: number): Promise<AirQuality> {
    return this.cache.getOrSet('airQuality', this.cache.keys.airQuality(lat, lon), () =>
      this.airQuality.findCurrent(lat, lon),
    );
  }
}
