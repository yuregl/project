import type { Document } from 'mongodb';

export interface DateRange {
  from: Date;
  to: Date;
}

const PAID = ['delivered', 'shipped'];
const TZ = 'America/Sao_Paulo';

export function overviewPipeline({ from, to }: DateRange): Document[] {
  return [
    { $match: { createdAt: { $gte: from, $lt: to } } },
    {
      $facet: {
        totals: [
          { $match: { status: { $in: PAID } } },
          { $group: { _id: null, revenue: { $sum: '$total' }, orders: { $sum: 1 }, avgTicket: { $avg: '$total' } } },
          { $project: { _id: 0, orders: 1, revenue: { $round: ['$revenue', 2] }, avgTicket: { $round: ['$avgTicket', 2] } } },
        ],
        byStatus: [
          { $group: { _id: '$status', orders: { $sum: 1 } } },
          { $sort: { orders: -1 } },
          { $project: { _id: 0, status: '$_id', orders: 1 } },
        ],
        byChannel: [
          { $match: { status: { $in: PAID } } },
          { $group: { _id: '$channel', orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
          { $project: { _id: 0, channel: '$_id', orders: 1, revenue: { $round: ['$revenue', 2] } } },
        ],
        ticketRanges: [
          { $bucket: { groupBy: '$total', boundaries: [0, 50, 100, 250, 500, 1000, 5000], default: '5000+', output: { orders: { $sum: 1 } } } },
          { $project: { _id: 0, from: '$_id', orders: 1 } },
        ],
      },
    },
    { $set: { totals: { $first: '$totals' } } },
  ];
}

export function topProductsPipeline({ from, to }: DateRange, limit: number): Document[] {
  return [
    { $match: { status: { $in: PAID }, createdAt: { $gte: from, $lt: to } } },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.productId',
        unitsSold: { $sum: '$items.quantity' },
        orders: { $sum: 1 },
        revenue: { $sum: { $multiply: ['$items.quantity', '$items.unitPrice'] } },
        avgSoldPrice: { $avg: '$items.unitPrice' },
      },
    },
    { $sort: { revenue: -1 } },
    { $limit: limit },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    {
      $project: {
        _id: 0,
        productId: '$_id',
        title: '$product.title',
        category: '$product.category',
        unitsSold: 1,
        orders: 1,
        revenue: { $round: ['$revenue', 2] },
        avgSoldPrice: { $round: ['$avgSoldPrice', 2] },
        currentPrice: '$product.price',
      },
    },
  ];
}

export function monthlyRevenuePipeline({ from, to }: DateRange): Document[] {
  return [
    { $match: { status: { $in: PAID }, createdAt: { $gte: from, $lt: to } } },
    {
      $group: {
        _id: { $dateTrunc: { date: '$createdAt', unit: 'month', timezone: TZ } },
        revenue: { $sum: '$total' },
        orders: { $sum: 1 },
      },
    },
    {
      $setWindowFields: {
        sortBy: { _id: 1 },
        output: {
          runningRevenue: { $sum: '$revenue', window: { documents: ['unbounded', 'current'] } },
          movingAvg3m: { $avg: '$revenue', window: { documents: [-2, 'current'] } },
          previousRevenue: { $shift: { output: '$revenue', by: -1, default: null } },
        },
      },
    },
    {
      $project: {
        _id: 0,
        month: { $dateToString: { date: '$_id', format: '%Y-%m', timezone: TZ } },
        orders: 1,
        revenue: { $round: ['$revenue', 2] },
        runningRevenue: { $round: ['$runningRevenue', 2] },
        movingAvg3m: { $round: ['$movingAvg3m', 2] },
        growthPct: {
          $cond: [
            { $gt: ['$previousRevenue', 0] },
            { $round: [{ $multiply: [{ $divide: [{ $subtract: ['$revenue', '$previousRevenue'] }, '$previousRevenue'] }, 100] }, 1] },
            null,
          ],
        },
      },
    },
  ];
}

export function topCustomersByStatePipeline({ from, to }: DateRange, perState: number): Document[] {
  return [
    { $match: { status: { $in: PAID }, createdAt: { $gte: from, $lt: to } } },
    { $group: { _id: '$customerId', spent: { $sum: '$total' }, orders: { $sum: 1 }, lastOrderAt: { $max: '$createdAt' } } },
    { $lookup: { from: 'customers', localField: '_id', foreignField: '_id', as: 'customer' } },
    { $unwind: '$customer' },
    { $setWindowFields: { partitionBy: '$customer.address.state', sortBy: { spent: -1 }, output: { rankInState: { $rank: {} } } } },
    { $match: { rankInState: { $lte: perState } } },
    {
      $group: {
        _id: '$customer.address.state',
        stateRevenue: { $sum: '$spent' },
        customers: {
          $push: { rank: '$rankInState', name: '$customer.name', orders: '$orders', spent: { $round: ['$spent', 2] }, lastOrderAt: '$lastOrderAt' },
        },
      },
    },
    { $sort: { stateRevenue: -1 } },
    { $limit: 10 },
    {
      $project: {
        _id: 0,
        state: '$_id',
        stateRevenue: { $round: ['$stateRevenue', 2] },
        customers: { $sortArray: { input: '$customers', sortBy: { rank: 1 } } },
      },
    },
  ];
}
