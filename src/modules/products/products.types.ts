export interface Product {
  id: number;
  title: string;
  description: string;
  category: string;
  price: number;
  discountPercentage: number;
  rating: number;
  stock: number;
  brand?: string;
  tags: string[];
  availabilityStatus: string;
  shippingInformation: string;
  warrantyInformation: string;
  returnPolicy: string;
  thumbnail: string;
  images: string[];
  reviews: { rating: number; comment: string; date: string; reviewerName: string }[];
}

export interface ProductSummary {
  id: number;
  title: string;
  price: number;
  rating: number;
  thumbnail: string;
}
