import { Module } from '@nestjs/common';
import { CitiesController } from './controllers/cities.controller';
import { AirQualityRepository } from './repositories/air-quality.repository';
import { GeocodingRepository } from './repositories/geocoding.repository';
import { WeatherRepository } from './repositories/weather.repository';
import { CitiesService } from './services/cities.service';

@Module({
  controllers: [CitiesController],
  providers: [CitiesService, GeocodingRepository, WeatherRepository, AirQualityRepository],
})
export class CitiesModule {}
