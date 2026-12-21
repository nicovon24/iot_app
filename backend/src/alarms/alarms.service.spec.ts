import { AppSession } from '../auth/auth.service';
import { EntitiesService } from '../entities/entities.service';
import { ThingsboardClientService } from '../thingsboard/thingsboard-client.service';
import { AlarmsService } from './alarms.service';

const session: AppSession = {
  tbUserId: 'u1',
  email: 'customer@example.com',
  authority: 'CUSTOMER_USER',
  customerId: 'c1',
  appRole: 'ADMIN',
  tbToken: 'token',
};

const alarm = (id: string, originator: string, status: string) => ({
  id: { id, entityType: 'ALARM' },
  originator: { id: originator, entityType: 'DEVICE' },
  type: 'TEMPERATURE',
  severity: 'CRITICAL',
  acknowledged: status.endsWith('ACK') && !status.endsWith('UNACK'),
  cleared: status.startsWith('CLEARED'),
  createdTime: 100,
  latest: { ALARM_FIELD: { status: { ts: 0, value: status }, startTs: { ts: 0, value: '100' } } },
});

describe('AlarmsService global pages', () => {
  let service: AlarmsService;
  let request: jest.Mock;
  let list: jest.Mock;
  const alarms = [
    alarm('a1', 'd1', 'ACTIVE_UNACK'),
    alarm('a2', 'd2', 'ACTIVE_ACK'),
    alarm('a3', 'd1', 'CLEARED_UNACK'),
    alarm('a4', 'd2', 'CLEARED_ACK'),
  ];

  beforeEach(() => {
    list = jest.fn(async (type: string) => ({
      data:
        type === 'DEVICE'
          ? [
              { id: 'd1', type: 'DEVICE' },
              { id: 'd2', type: 'DEVICE' },
            ]
          : [],
      totalElements: type === 'DEVICE' ? 2 : 0,
      totalPages: 1,
      hasNext: false,
    }));
    request = jest.fn(
      async (
        _method: string,
        path: string,
        body: {
          entityFilter: { entityList: string[] };
          pageLink: {
            page: number;
            pageSize: number;
            statusList: string[];
            severityList?: string[];
          };
        },
      ) => {
        if (path !== '/api/alarmsQuery/find') throw new Error(`Unexpected alarm endpoint: ${path}`);
        const matching = alarms.filter(
          (item) =>
            body.entityFilter.entityList.includes(item.originator.id) &&
            body.pageLink.statusList.includes(item.cleared ? 'CLEARED' : 'ACTIVE') &&
            (!body.pageLink.severityList || body.pageLink.severityList.includes(item.severity)),
        );
        const { page, pageSize } = body.pageLink;
        return {
          data: matching.slice(page * pageSize, (page + 1) * pageSize),
          totalElements: matching.length,
          totalPages: Math.ceil(matching.length / pageSize),
          hasNext: (page + 1) * pageSize < matching.length,
        };
      },
    );
    service = new AlarmsService(
      { request } as unknown as ThingsboardClientService,
      { list } as unknown as EntitiesService,
    );
  });

  it('returns bounded pages across active and cleared alarms without per-entity requests', async () => {
    const page = await service.getAllScoped(session, { page: 1, pageSize: 2 });
    expect(page.data.map((item) => item.id.id)).toEqual(['a3', 'a4']);
    expect(page.totalElements).toBe(4);
    expect(
      request.mock.calls.every(([, path]: [string, string]) => path === '/api/alarmsQuery/find'),
    ).toBe(true);
  });

  it('preserves exact status and severity filters', async () => {
    const page = await service.getAllScoped(
      session,
      { page: 0, pageSize: 2 },
      'CRITICAL',
      'ACTIVE_UNACK',
    );
    expect(page.data.map((item) => item.id.id)).toEqual(['a1']);
    expect(page.totalElements).toBe(1);
  });

  it('fails closed if ThingsBoard returns an originator outside the authorized IDs', async () => {
    request.mockResolvedValue({
      data: [alarm('rogue', 'outside', 'ACTIVE_UNACK')],
      totalElements: 1,
      totalPages: 1,
      hasNext: false,
    });
    await expect(service.getAllScoped(session, { page: 0, pageSize: 2 })).rejects.toThrow(
      'out-of-scope originator',
    );
  });

  it('returns no alarms when the session is absent', async () => {
    const result = await service.getAllScoped(null, { page: 0, pageSize: 50 });
    expect(result.data).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });

  it.each([100, 1000, 5000])('uses 100-ID batches for %i devices', async (entityCount) => {
    list.mockImplementation(async (type: string) => ({
      data:
        type === 'DEVICE'
          ? Array.from({ length: entityCount }, (_, index) => ({ id: `d${index}`, type }))
          : [],
      totalElements: type === 'DEVICE' ? entityCount : 0,
      totalPages: 1,
      hasNext: false,
    }));
    request.mockResolvedValue({ data: [], totalElements: 0, totalPages: 0, hasNext: false });
    const result = await service.getAllScoped(session, { page: 0, pageSize: 50 });
    expect(result.totalElements).toBe(0);
    expect(request).toHaveBeenCalledTimes((entityCount / 100) * 2);
    expect(
      request.mock.calls.every(
        ([, path, body]: [string, string, { entityFilter: { entityList: string[] } }]) =>
          path === '/api/alarmsQuery/find' && body.entityFilter.entityList.length <= 100,
      ),
    ).toBe(true);
  });
});
