import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { appConfig } from '../../../infra/config/app.config';
import { HttpClientService } from '../../../infra/http/http-client.service';
import type { Pokemon, Species } from '../pokemon.types';

interface RawPokemon {
  id: number;
  name: string;
  height: number;
  weight: number;
  types: { type: { name: string } }[];
  stats: { base_stat: number; stat: { name: string } }[];
  abilities: { ability: { name: string }; is_hidden: boolean }[];
  sprites: { front_default: string | null; other?: { 'official-artwork'?: { front_default: string | null } } };
}

interface RawSpecies {
  is_legendary: boolean;
  is_mythical: boolean;
  color: { name: string };
  genera: { genus: string; language: { name: string } }[];
  flavor_text_entries: { flavor_text: string; language: { name: string } }[];
  evolution_chain: { url: string };
}

interface RawChainLink {
  species: { name: string };
  evolves_to: RawChainLink[];
}

const english = <T extends { language: { name: string } }>(list: T[]) => list.find((x) => x.language.name === 'en');

@Injectable()
export class PokeApiRepository {
  constructor(
    private readonly http: HttpClientService,
    @Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>,
  ) {}

  async findPokemon(name: string): Promise<Pokemon> {
    const p = await this.http.getJson<RawPokemon>('pokemon', `${this.config.upstream.pokemon}/pokemon/${encodeURIComponent(name)}`);
    return {
      id: p.id,
      name: p.name,
      heightM: p.height / 10,
      weightKg: p.weight / 10,
      types: p.types.map((t) => t.type.name),
      abilities: p.abilities.map((a) => ({ name: a.ability.name, hidden: a.is_hidden })),
      stats: Object.fromEntries(p.stats.map((s) => [s.stat.name, s.base_stat])),
      image: p.sprites.other?.['official-artwork']?.front_default ?? p.sprites.front_default,
    };
  }

  async findSpecies(name: string): Promise<Species> {
    const s = await this.http.getJson<RawSpecies>('pokemon', `${this.config.upstream.pokemon}/pokemon-species/${encodeURIComponent(name)}`);
    return {
      genus: english(s.genera)?.genus ?? null,
      description: english(s.flavor_text_entries)?.flavor_text.replace(/[\n\f\r]+/g, ' ') ?? null,
      legendary: s.is_legendary,
      mythical: s.is_mythical,
      color: s.color.name,
      evolutionChainId: s.evolution_chain.url.split('/').filter(Boolean).pop()!,
    };
  }

  async findEvolutionChain(id: string): Promise<string[][]> {
    const data = await this.http.getJson<{ chain: RawChainLink }>('pokemon', `${this.config.upstream.pokemon}/evolution-chain/${id}`);
    const stages: string[][] = [];
    let level: RawChainLink[] = [data.chain];
    while (level.length > 0) {
      stages.push(level.map((l) => l.species.name));
      level = level.flatMap((l) => l.evolves_to);
    }
    return stages;
  }
}
