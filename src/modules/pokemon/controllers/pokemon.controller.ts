import { BadRequestException, Controller, Get, Param } from '@nestjs/common';
import { PokemonService } from '../services/pokemon.service';

@Controller('api/web/pokemon')
export class PokemonController {
  constructor(private readonly pokemon: PokemonService) {}

  @Get(':name')
  details(@Param('name') name: string) {
    if (!/^[a-zA-Z0-9-]{1,40}$/.test(name)) throw new BadRequestException('nome inválido');
    return this.pokemon.getDetails(name.toLowerCase());
  }
}
