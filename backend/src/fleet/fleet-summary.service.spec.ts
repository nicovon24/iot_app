import { FleetSummaryService } from './fleet-summary.service';
import { AppSession } from '../auth/auth.service';

const session: AppSession = {
  tbUserId: 'user-1',
  email: 'operator@example.com',
  authority: 'CUSTOMER_USER',
  customerId: 'customer-1',
  appRole: 'READER',
  tbToken: 'token',
  thingsboardUrl: 'https://thingsboard.cloud',
};

describe('FleetSummaryService', () => {
  const entities = { list: jest.fn() };
  const tb = { request: jest.fn() };
  const service = new FleetSummaryService(entities as never, tb as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([100, 1000, 5000])(
    'keeps upstream reads bounded for a fleet of %i devices',
    async (fleetSize) => {
      const pageEntities = Array.from({ length: 100 }, (_, index) => ({
        id: `device-${index}`,
        type: 'DEVICE',
        name: `Pump ${index}`,
      }));
      entities.list.mockResolvedValue({
        data: pageEntities,
        totalElements: fleetSize,
        totalPages: Math.ceil(fleetSize / 100),
        hasNext: fleetSize > 100,
      });
      tb.request.mockImplementation((_method: string, path: string) => {
        if (path === '/api/entitiesQuery/find')
          return Promise.resolve({
            data: pageEntities.map((entity) => ({
              entityId: { id: entity.id, entityType: 'DEVICE' },
              latest: {
                TIME_SERIES: {
                  latitude: { ts: 1000, value: '-34.6' },
                  longitude: { ts: 1000, value: '-58.4' },
                },
                ATTRIBUTE: { active: { ts: 1000, value: 'true' } },
              },
            })),
          });
        if (path === '/api/alarmsQuery/find') return Promise.resolve({ data: [], hasNext: false });
        throw new Error(`Unexpected ThingsBoard route: ${path}`);
      });

      const result = await service.list(session, 'DEVICE', { page: 0, pageSize: 100 });

      expect(result.data).toHaveLength(100);
      expect(result.totalElements).toBe(fleetSize);
      expect(result.data[0].position).toEqual([-34.6, -58.4]);
      expect(result.data[0].connectivity).toBe('online');
      expect(result.data[0].telemetry.latitude.value).toBe('-34.6');
      expect(entities.list).toHaveBeenCalledWith('DEVICE', session, {
        page: 0,
        pageSize: 100,
      });
      expect(tb.request).toHaveBeenCalledTimes(2);
      const requestedIds = tb.request.mock.calls.map(([, , body]) => body.entityFilter.entityList);
      expect(requestedIds).toEqual([
        pageEntities.map((entity) => entity.id),
        pageEntities.map((entity) => entity.id),
      ]);
    },
  );

  it('does not query ThingsBoard for an empty authorized page', async () => {
    entities.list.mockResolvedValue({
      data: [],
      totalElements: 0,
      totalPages: 0,
      hasNext: false,
    });

    const result = await service.list(session, 'ASSET', { page: 0, pageSize: 100 });

    expect(result.data).toEqual([]);
    expect(tb.request).not.toHaveBeenCalled();
  });

  it('keeps unknown connectivity and excludes out-of-scope query rows', async () => {
    entities.list.mockResolvedValue({
      data: [{ id: 'device-1', type: 'DEVICE', name: 'Visible' }],
      totalElements: 1,
      totalPages: 1,
      hasNext: false,
    });
    tb.request.mockImplementation((_method: string, path: string) => {
      if (path === '/api/entitiesQuery/find')
        return Promise.resolve({
          data: [
            { entityId: { id: 'device-1' }, latest: { TIME_SERIES: {} } },
            { entityId: { id: 'device-secret' }, latest: { TIME_SERIES: {} } },
          ],
        });
      return Promise.resolve({
        data: [
          { originator: { id: 'device-1' }, severity: 'MAJOR', cleared: false },
          { originator: { id: 'device-secret' }, severity: 'CRITICAL', cleared: false },
        ],
        hasNext: false,
      });
    });

    const result = await service.list(session, 'DEVICE', { page: 0, pageSize: 100 });

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      position: null,
      connectivity: 'unknown',
      severity: 'MAJOR',
    });
  });

  it('reads all active alarm pages and chooses the highest severity', async () => {
    entities.list.mockResolvedValue({
      data: [{ id: 'device-1', type: 'DEVICE', name: 'Visible' }],
      totalElements: 1,
      totalPages: 1,
      hasNext: false,
    });
    tb.request.mockImplementation(
      (_method: string, path: string, body: { pageLink: { page: number } }) => {
        if (path === '/api/entitiesQuery/find') return Promise.resolve({ data: [] });
        return Promise.resolve({
          data: [
            {
              originator: { id: 'device-1' },
              severity: body.pageLink.page === 0 ? 'WARNING' : 'CRITICAL',
              cleared: false,
            },
          ],
          hasNext: body.pageLink.page === 0,
        });
      },
    );

    const result = await service.list(session, 'DEVICE', { page: 0, pageSize: 100 });

    expect(result.data[0].severity).toBe('CRITICAL');
    expect(tb.request).toHaveBeenCalledTimes(3);
  });
});
