import { IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class UpsertPromotionDto {
  @IsNumber()
  @Min(1)
  @Max(90)
  discountPercent: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  label?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  durationMinutes?: number;
}
