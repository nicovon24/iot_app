import { AppSession } from '../auth/auth.service';
import { RedisService } from '../thingsboard/redis.service';
import { ThingsboardClientService } from '../thingsboard/thingsboard-client.service';
import { TbPageData } from '../types';
import { EntitiesService } from './entities.service';

const session: AppSession = {
  tbUserId: 'u1',
  email: 'customer@example.com',
  authority: 'CUSTOMER_USER',
  customerId: 'c1',
  appRole: 'ADMIN',
  tbToken: 'token',
};

const rows = {
  c1: Array.from({ length: 7 }, (_, i) => ({ id: { id: `a${i}` }, name: `A${i}` })),
  c2: Array.from({ length: 8 }, (_, i) => ({ id: { id: `b${i}` }, name: `B${i}` })),
  other: Array.from({ length: 3 }, (_, i) => ({ id: { id: `x${i}` }, name: `X${i}` })),
};

describe('EntitiesService customer-scoped pages', () => {
  let service: EntitiesService;
  let request: jest.Mock;

  beforeEach(() => {
    request = jest.fn(async (_method: string, path: string) => {
      const url = new URL(path, 'https://tb.example');
      const customerId = url.pathname.split('/')[3] as keyof typeof rows;
      const all = rows[customerId] ?? [];
      const page = Number(url.searchParams.get('page') ?? 0);
      const size = Number(url.searchParams.get('pageSize') ?? 200);
      const search = url.searchParams.get('textSearch')?.toLowerCase();
      const filtered = search ? all.filter((row) => row.name.toLowerCase().includes(search)) : all;
      return {
        data: filtered.slice(page * size, (page + 1) * size),
        totalPages: Math.ceil(filtered.length / size),
        totalElements: filtered.length,
        hasNext: (page + 1) * size < filtered.length,
      } satisfies TbPageData<(typeof all)[number]>;
    });
    const redis = { get: jest.fn(), mget: jest.fn(), set: jest.fn() };
    service = new EntitiesService(
      { request } as unknown as ThingsboardClientService,
      redis as unknown as RedisService,
    );
    jest.spyOn(service, 'resolveScopedCustomerIds').mockResolvedValue(['c1', 'c2']);
  });

  it('returns a page crossing the customer boundary without fetching all rows', async () => {
    const page = await service.list('DEVICE', session, { page: 1, pageSize: 5 });
    expect(page.data.map((row) => row.id)).toEqual(['a5', 'a6', 'b0', 'b1', 'b2']);
    expect(page.totalElements).toBe(15);
    expect(page.totalPages).toBe(3);
    expect(page.hasNext).toBe(true);
    expect(request).not.toHaveBeenCalledWith('GET', expect.stringContaining('/customer/other/'));
    expect(
      request.mock.calls.every(([, path]: [string, string]) =>
        new URL(path, 'https://tb.example').searchParams.has('pageSize'),
      ),
    ).toBe(true);
    expect(
      request.mock.calls.some(([, path]: [string, string]) => path.includes('pageSize=200')),
    ).toBe(false);
  });

  it('fetches only the intersecting data page for a deep offset', async () => {
    const page = await service.list('ASSET', session, { page: 3, pageSize: 4 });
    expect(page.data.map((row) => row.id)).toEqual(['b5', 'b6', 'b7']);
    expect(page.totalElements).toBe(15);
    expect(page.hasNext).toBe(false);
    expect(
      request.mock.calls.filter(([, path]: [string, string]) => path.includes('pageSize=4')).length,
    ).toBeLessThanOrEqual(2);
  });

  it('returns an empty page with the correct total', async () => {
    const page = await service.list('DEVICE', session, { page: 9, pageSize: 5 });
    expect(page.data).toEqual([]);
    expect(page.totalElements).toBe(15);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('applies text search before counting and slicing', async () => {
    const page = await service.list('DEVICE', session, { page: 0, pageSize: 3, textSearch: 'B' });
    expect(page.data.map((row) => row.id)).toEqual(['b0', 'b1', 'b2']);
    expect(page.totalElements).toBe(8);
  });

  it.each([100, 1000, 5000])('keeps a deep page bounded with %i devices', async (entityCount) => {
    const large = Array.from({ length: entityCount }, (_, i) => ({
      id: { id: `large-${i}` },
      name: `Large ${i}`,
    }));
    request.mockImplementation(async (_method: string, path: string) => {
      const url = new URL(path, 'https://tb.example');
      const page = Number(url.searchParams.get('page') ?? 0);
      const size = Number(url.searchParams.get('pageSize') ?? 200);
      const data = url.pathname.includes('/customer/c1/')
        ? large.slice(page * size, (page + 1) * size)
        : [];
      return {
        data,
        totalPages: Math.ceil(large.length / size),
        totalElements: url.pathname.includes('/customer/c1/') ? large.length : 0,
        hasNext: (page + 1) * size < large.length,
      };
    });

    const requestedPage = Math.floor(entityCount / 10);
    const firstIndex = requestedPage * 5;
    const page = await service.list('DEVICE', session, { page: requestedPage, pageSize: 5 });
    expect(page.data.map((row) => row.id)).toEqual([
      `large-${firstIndex}`,
      `large-${firstIndex + 1}`,
      `large-${firstIndex + 2}`,
      `large-${firstIndex + 3}`,
      `large-${firstIndex + 4}`,
    ]);
    expect(page.totalElements).toBe(entityCount);
    expect(request).toHaveBeenCalledTimes(3);
  });
});
