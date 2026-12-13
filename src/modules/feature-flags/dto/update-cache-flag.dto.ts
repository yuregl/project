import { IsBoolean, IsInt, IsObject, IsOptional, Max, Min } from 'class-validator';

const MAX_TTL = 30 * 86_400;

export class CacheResourceOverrideDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_TTL)
  ttlSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_TTL)
  staleSeconds?: number;
}

export class UpdateCacheFlagDto extends CacheResourceOverrideDto {
  @IsOptional()
  @IsObject()
  resources?: Record<string, CacheResourceOverrideDto>;
}
