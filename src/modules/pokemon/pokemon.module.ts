import { Module } from '@nestjs/common';
import { PokemonController } from './controllers/pokemon.controller';
import { PokeApiRepository } from './repositories/pokeapi.repository';
import { PokemonService } from './services/pokemon.service';

@Module({
  controllers: [PokemonController],
  providers: [PokemonService, PokeApiRepository],
})
export class PokemonModule {}
