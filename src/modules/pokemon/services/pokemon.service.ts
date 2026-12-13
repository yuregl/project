import { Injectable } from '@nestjs/common';
import { CacheService } from '../../../infra/redis/cache.service';
import { PokeApiRepository } from '../repositories/pokeapi.repository';

@Injectable()
export class PokemonService {
  constructor(
    private readonly cache: CacheService,
    private readonly pokeApi: PokeApiRepository,
  ) {}

  async getDetails(name: string) {
    const k = this.cache.keys;
    const [pokemon, species] = await Promise.all([
      this.cache.getOrSet('pokemon', k.pokemon(name), () => this.pokeApi.findPokemon(name)),
      this.cache.getOrSet('pokemon', k.pokemonSpecies(name), () => this.pokeApi.findSpecies(name)),
    ]);
    const evolution = await this.cache.getOrSet('pokemon', k.evolutionChain(species.evolutionChainId), () =>
      this.pokeApi.findEvolutionChain(species.evolutionChainId),
    );
    return { ...pokemon, ...species, evolution };
  }
}
