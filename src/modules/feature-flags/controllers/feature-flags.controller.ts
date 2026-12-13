import { Body, Controller, Delete, Get, Param, Patch } from '@nestjs/common';
import { UpdateCacheFlagDto } from '../dto/update-cache-flag.dto';
import { FeatureFlagsService } from '../services/feature-flags.service';

@Controller('admin/feature-flags')
export class FeatureFlagsController {
  constructor(private readonly flags: FeatureFlagsService) {}

  @Get('cache')
  get() {
    return this.flags.getCacheFlag();
  }

  @Patch('cache')
  update(@Body() dto: UpdateCacheFlagDto) {
    return this.flags.updateCacheFlag(dto);
  }

  @Delete('cache/resources/:resource')
  resetResource(@Param('resource') resource: string) {
    return this.flags.resetResource(resource);
  }
}
