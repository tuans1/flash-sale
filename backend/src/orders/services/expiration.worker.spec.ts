import { ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../database/prisma.service.js';
import { ExpirationWorker } from './expiration.worker.js';
import { OrdersService } from './orders.service.js';

describe('ExpirationWorker', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const entries = [
    { id: 'a', orderId: 'order-a', expiresAt: new Date('2025-01-01') },
    { id: 'b', orderId: 'order-b', expiresAt: new Date('2025-01-02') },
  ];
  let worker: ExpirationWorker;
  const query = vi.fn();
  const findMany = vi.fn();
  const expire = vi.fn();

  beforeEach(async () => {
    query.mockReset().mockResolvedValue([{ now }]);
    findMany.mockReset();
    expire.mockReset().mockResolvedValue(true);
    const moduleRef = await Test.createTestingModule({
      providers: [
        ExpirationWorker,
        {
          provide: PrismaService,
          useValue: { $queryRaw: query, inventoryReservation: { findMany } },
        },
        { provide: OrdersService, useValue: { expire } },
        { provide: ConfigService, useValue: { getOrThrow: () => true } },
      ],
    }).compile();
    worker = moduleRef.get(ExpirationWorker);
  });

  it('continues past a failed reservation and retries after a scan wraps', async () => {
    findMany
      .mockResolvedValueOnce(entries)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([entries[0]]);
    expire.mockRejectedValueOnce(new Error('temporary database failure'));
    await worker.run();
    expect(expire).toHaveBeenCalledWith('order-b');
    await worker.run();
    await worker.run();
    expect(expire.mock.calls.filter(([id]) => id === 'order-a')).toHaveLength(
      2,
    );
    expect(findMany.mock.calls[1][0].where.OR).toEqual([
      { expiresAt: { gt: entries[1].expiresAt } },
      { expiresAt: entries[1].expiresAt, id: { gt: 'b' } },
    ]);
  });

  it('does not overlap scans and stops on module shutdown', async () => {
    let finish!: (value: typeof entries) => void;
    findMany.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = worker.run();
    await vi.waitFor(() => expect(findMany).toHaveBeenCalledOnce());
    await worker.run();
    expect(findMany).toHaveBeenCalledOnce();
    const shutdown = worker.onModuleDestroy();
    finish([]);
    await first;
    await shutdown;
    await worker.run();
    expect(findMany).toHaveBeenCalledOnce();
  });

  it('runs automatically on the configured schedule', async () => {
    vi.useFakeTimers();
    findMany.mockResolvedValue([]);
    const moduleRef = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot()],
      providers: [
        ExpirationWorker,
        {
          provide: PrismaService,
          useValue: { $queryRaw: query, inventoryReservation: { findMany } },
        },
        { provide: OrdersService, useValue: { expire } },
        { provide: ConfigService, useValue: { getOrThrow: () => true } },
      ],
    }).compile();
    try {
      await moduleRef.init();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(findMany).toHaveBeenCalledOnce();
    } finally {
      await moduleRef.close();
      vi.useRealTimers();
    }
  });
});
