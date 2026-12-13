import { Controller, Get, Param } from '@nestjs/common';
import { CitiesService } from '../services/cities.service';

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

@Controller('api')
export class CitiesController {
  constructor(private readonly cities: CitiesService) {}

  @Get('web/cities/:name/dashboard')
  web(@Param('name') name: string) {
    return this.cities.getDashboard(name);
  }

  @Get('mobile/cities/:name/dashboard')
  async mobile(@Param('name') name: string) {
    const { city, weather, airQuality, degraded } = await this.cities.getDashboard(name);
    return {
      title: [city.name, city.state, city.countryCode].filter(Boolean).join(', '),
      population: city.population ? compact.format(city.population) : null,
      weather: weather && { now: `${Math.round(weather.temperatureC)}°C`, condition: weather.condition },
      air: airQuality?.level ?? null,
      degraded,
    };
  }
}
