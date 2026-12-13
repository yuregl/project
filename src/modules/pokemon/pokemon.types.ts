export interface Pokemon {
  id: number;
  name: string;
  heightM: number;
  weightKg: number;
  types: string[];
  abilities: { name: string; hidden: boolean }[];
  stats: Record<string, number>;
  image: string | null;
}

export interface Species {
  genus: string | null;
  description: string | null;
  legendary: boolean;
  mythical: boolean;
  color: string;
  evolutionChainId: string;
}
