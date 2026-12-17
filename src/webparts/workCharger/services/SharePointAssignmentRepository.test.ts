jest.mock('@microsoft/sp-http', () => ({
  SPHttpClient: { configurations: { v1: {} } }
}));

import type { SPHttpClient } from '@microsoft/sp-http';
import {
  mapAssignmentItem,
  mapPeoplePickerResults,
  SharePointAssignmentRepository,
  toIsoDateOnly,
  toSharePointDate
} from './SharePointAssignmentRepository';

interface IRecordedRequest {
  method: string;
  url: string;
  body?: string;
  headers?: { [key: string]: string };
}

interface IFakeResult {
  status?: number;
  body?: unknown;
}

interface IFakeResponse {
  ok: boolean;
  status: number;
  statusText: string;
  json(): Promise<unknown>;
}

type Handler = (method: string, url: string, options?: { body?: string; headers?: { [key: string]: string } }) => IFakeResult;

function fakeResponse(result: IFakeResult): IFakeResponse {
  const status: number = result.status || 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : 'Error',
    json: () => Promise.resolve(result.body)
  };
}

class FakeSpHttpClient {
  public requests: IRecordedRequest[] = [];

  public constructor(private readonly handler: Handler) {}

  public get(url: string, _config: unknown, options?: { headers?: { [key: string]: string } }): Promise<IFakeResponse> {
    this.requests.push({ method: 'GET', url, headers: options && options.headers });
    return Promise.resolve(fakeResponse(this.handler('GET', url, options)));
  }

  public post(
    url: string,
    _config: unknown,
    options: { body?: string; headers?: { [key: string]: string } }
  ): Promise<IFakeResponse> {
    this.requests.push({ method: 'POST', url, body: options.body, headers: options.headers });
    return Promise.resolve(fakeResponse(this.handler('POST', url, options)));
  }

  public beginBatch(): {
    post: (url: string, config: unknown, options: { body?: string; headers?: { [key: string]: string } }) => Promise<IFakeResponse>;
    execute: () => Promise<unknown>;
  } {
    return {
      post: (): Promise<IFakeResponse> => Promise.reject(new Error('unexpected batch')),
      execute: (): Promise<unknown> => Promise.resolve(undefined)
    };
  }
}

const PROJECTS_BODY: unknown = {
  value: [{ Id: 1, Title: 'MES 고도화', Code: 'PRJ-101', Status: '진행' }]
};

const ASSIGNMENT_BODY: unknown = {
  value: [
    {
      Id: 10,
      ProjectId: 1,
      AssigneeId: 5,
      Assignee: {
        Title: '김민준',
        EMail: 'kim@contoso.com'
      },
      Role: 'Primary',
      StartDate: '2024-01-01T00:00:00Z',
      EndDate: null,
      HandoverNote: '1차 오픈'
    }
  ]
};

const SITE_USERS_BODY: unknown = {
  value: [
    {
      Id: 5,
      Title: '김민준',
      LoginName: 'i:0#.f|membership|kim@contoso.com',
      Email: 'kim@contoso.com'
    }
  ]
};

function repository(handler: Handler): { repo: SharePointAssignmentRepository; client: FakeSpHttpClient } {
  const client: FakeSpHttpClient = new FakeSpHttpClient(handler);
  const repo: SharePointAssignmentRepository = new SharePointAssignmentRepository({
    spHttpClient: client as unknown as SPHttpClient,
    webUrl: 'https://contoso.sharepoint.com/sites/team/',
    projectsListTitle: 'WorkChargerProjects',
    assignmentsListTitle: 'WorkChargerAssignments'
  });
  return { repo, client };
}

describe('SharePointAssignmentRepository helpers', () => {
  it('converts ISO date to SharePoint UTC date and back', () => {
    expect(toSharePointDate('2026-12-04')).toBe('2026-12-04T00:00:00Z');
    expect(toIsoDateOnly('2026-12-04T00:00:00Z')).toBe('2026-12-04');
    expect(toIsoDateOnly('/Date(1796342400000)/')).toBe('2026-12-04');
    expect(toIsoDateOnly('')).toBeUndefined();
  });

  it('maps a SharePoint assignment with expanded user fields', () => {
    const mapped = mapAssignmentItem({
      Id: 10,
      ProjectId: 1,
      AssigneeId: 5,
      Assignee: {
        Id: 5,
        Title: '김민준',
        EMail: 'kim@contoso.com',
        LoginName: 'i:0#.f|membership|kim@contoso.com'
      },
      Role: 'Secondary',
      StartDate: '2024-01-01T00:00:00Z',
      EndDate: '2025-06-30T00:00:00Z',
      HandoverNote: '메모'
    });
    expect(mapped).toEqual({
      id: 10,
      projectId: 1,
      assignee: {
        id: 'i:0#.f|membership|kim@contoso.com',
        displayName: '김민준',
        email: 'kim@contoso.com'
      },
      role: 'Secondary',
      startDate: '2024-01-01',
      endDate: '2025-06-30',
      handoverNote: '메모'
    });
  });

  it('deduplicates and filters people picker results', () => {
    const people = mapPeoplePickerResults([
      {
        Key: 'i:0#.f|membership|kim@contoso.com',
        DisplayText: '김민준',
        EntityType: 'User',
        EntityData: { Email: 'kim@contoso.com', Title: '김민준' }
      },
      {
        Key: 'i:0#.f|membership|kim@contoso.com',
        DisplayText: '김민준 (중복)',
        EntityType: 'User'
      },
      { Key: 'group-key', DisplayText: '그룹', EntityType: 'SharePointGroup' }
    ]);
    expect(people).toEqual([
      { id: 'i:0#.f|membership|kim@contoso.com', displayName: '김민준', email: 'kim@contoso.com' }
    ]);
  });
});

describe('SharePointAssignmentRepository', () => {
  it('reads projects and assignments from the configured lists', async () => {
    const { repo, client } = repository((method: string, url: string): IFakeResult => {
      if (method === 'GET' && url.indexOf('WorkChargerProjects') >= 0) {
        return { body: PROJECTS_BODY };
      }
      if (method === 'GET' && url.indexOf('WorkChargerAssignments') >= 0) {
        return { body: ASSIGNMENT_BODY };
      }
      if (method === 'GET' && url.indexOf('/siteusers') >= 0) {
        return { body: SITE_USERS_BODY };
      }
      return { status: 404, body: {} };
    });

    const projects = await repo.getProjects();
    const assignments = await repo.getAssignments();
    expect(projects).toEqual([{ id: 1, title: 'MES 고도화', code: 'PRJ-101', status: '진행' }]);
    expect(assignments.length).toBe(1);
    expect(assignments[0].assignee.displayName).toBe('김민준');
    expect(assignments[0].assignee.id).toBe('i:0#.f|membership|kim@contoso.com');
    expect(client.requests[0].url).toContain("getbytitle('WorkChargerProjects')/items");
    const assignmentRead = client.requests.filter((r: IRecordedRequest) => r.url.indexOf('WorkChargerAssignments') >= 0)[0];
    expect(assignmentRead.url).toContain('$expand=Assignee');
    expect(assignmentRead.url).toContain('Assignee/Title');
  });

  it('reports a clear error when a list is missing', async () => {
    const { repo } = repository((): IFakeResult => ({
      status: 404,
      body: { 'odata.error': { message: { value: 'List not found' } } }
    }));
    await expect(repo.getProjects()).rejects.toThrow("목록 'WorkChargerProjects'을 읽지 못했습니다");
  });

  it('resolves the user id and creates an assignment item', async () => {
    const { repo, client } = repository((method: string, url: string): IFakeResult => {
      if (url.indexOf('ensureuser') >= 0) {
        return { body: { Id: 7, LoginName: 'i:0#.f|membership|new@contoso.com', Title: '신규 담당' } };
      }
      if (method === 'GET' && url.indexOf('WorkChargerProjects') >= 0) {
        return { body: PROJECTS_BODY };
      }
      if (method === 'POST' && url.indexOf('WorkChargerAssignments') >= 0) {
        return {
          body: {
            Id: 101,
            Title: 'MES 고도화 - 신규 담당',
            ProjectId: 1,
            AssigneeId: 7,
            Assignee: {
              Id: 7,
              Title: '신규 담당',
              EMail: 'new@contoso.com',
              LoginName: 'i:0#.f|membership|new@contoso.com'
            },
            Role: 'Primary',
            StartDate: '2026-12-04T00:00:00Z',
            EndDate: null,
            HandoverNote: ''
          }
        };
      }
      return { status: 404, body: {} };
    });

    const created = await repo.addAssignment({
      projectId: 1,
      assignee: { id: 'i:0#.f|membership|new@contoso.com', displayName: '신규 담당' },
      role: 'Primary',
      startDate: '2026-12-04'
    });
    expect(created.id).toBe(101);
    expect(created.assignee.displayName).toBe('신규 담당');
    const post = client.requests.filter(
      (r: IRecordedRequest) => r.method === 'POST' && r.url.indexOf('WorkChargerAssignments') >= 0
    )[0];
    const sent = JSON.parse(post.body || '{}');
    expect(sent.ProjectId).toBe(1);
    expect(sent.AssigneeId).toBe(7);
    expect(sent.StartDate).toBe('2026-12-04T00:00:00Z');
    expect(sent.EndDate).toBeNull();
    expect(sent.Title).toBe('MES 고도화 - 신규 담당');
  });

  it('updates with MERGE and deletes with the DELETE verb', async () => {
    const { repo, client } = repository((method: string, url: string): IFakeResult => {
      if (url.indexOf('ensureuser') >= 0) {
        return { body: { Id: 5 } };
      }
      if (method === 'GET' && url.indexOf('WorkChargerProjects') >= 0) {
        return { body: PROJECTS_BODY };
      }
      return { status: 204, body: undefined };
    });

    await repo.updateAssignment({
      id: 10,
      projectId: 1,
      assignee: { id: '5', displayName: '김민준' },
      role: 'Primary',
      startDate: '2024-01-01',
      endDate: '2025-12-31'
    });
    await repo.deleteAssignment(10);

    const posts = client.requests.filter((r: IRecordedRequest) => r.method === 'POST');
    expect(posts[0].url).toContain('/items(10)');
    expect(posts[0].headers && posts[0].headers['X-HTTP-Method']).toBe('MERGE');
    expect(posts[1].headers && posts[1].headers['X-HTTP-Method']).toBe('DELETE');
  });

  it('saves a handover as end + create and rolls back if create fails', async () => {
    const { repo, client } = repository((method: string, url: string): IFakeResult => {
      if (method === 'GET' && url.indexOf('WorkChargerProjects') >= 0) {
        return { body: PROJECTS_BODY };
      }
      if (method === 'POST' && url.indexOf('WorkChargerAssignments') >= 0 && url.indexOf('/items(10)') >= 0) {
        return { status: 204, body: undefined };
      }
      if (method === 'POST' && url.indexOf('WorkChargerAssignments') >= 0) {
        return {
          body: {
            Id: 102,
            ProjectId: 1,
            AssigneeId: 8,
            Assignee: {
              Id: 8,
              Title: '새 담당',
              EMail: 'next@contoso.com',
              LoginName: 'i:0#.f|membership|next@contoso.com'
            },
            Role: 'Primary',
            StartDate: '2026-12-04T00:00:00Z',
            EndDate: null,
            HandoverNote: ''
          }
        };
      }
      return { status: 404, body: {} };
    });

    const created = await repo.applyHandover(
      {
        id: 10,
        projectId: 1,
        assignee: { id: '5', displayName: '김민준' },
        role: 'Primary',
        startDate: '2024-01-01',
        endDate: '2026-12-03'
      },
      {
        projectId: 1,
        assignee: { id: '8', displayName: '새 담당' },
        role: 'Primary',
        startDate: '2026-12-04'
      }
    );
    expect(created.id).toBe(102);
    const posts = client.requests.filter((r: IRecordedRequest) => r.method === 'POST');
    expect(posts.length).toBe(2);
    expect(posts[0].url).toContain('/items(10)');
    expect(posts[0].headers && posts[0].headers['X-HTTP-Method']).toBe('MERGE');
    expect(posts[1].url).toContain('WorkChargerAssignments');
    expect(posts[1].url.indexOf('/items(')).toBeLessThan(0);
    expect(posts[1].headers && posts[1].headers['X-HTTP-Method']).toBeUndefined();
  });

  it('rolls back the end date when the new assignment cannot be created', async () => {
    let mergeCount = 0;
    const { repo, client } = repository((method: string, url: string): IFakeResult => {
      if (method === 'GET' && url.indexOf('WorkChargerProjects') >= 0) {
        return { body: PROJECTS_BODY };
      }
      if (method === 'POST' && url.indexOf('WorkChargerAssignments') >= 0 && url.indexOf('/items(10)') >= 0) {
        mergeCount += 1;
        return { status: 204, body: undefined };
      }
      if (method === 'POST' && url.indexOf('WorkChargerAssignments') >= 0) {
        return { status: 500, body: { error: { message: 'boom' } } };
      }
      return { status: 404, body: {} };
    });

    await expect(
      repo.applyHandover(
        {
          id: 10,
          projectId: 1,
          assignee: { id: '5', displayName: '김민준' },
          role: 'Primary',
          startDate: '2024-01-01'
        },
        {
          projectId: 1,
          assignee: { id: '8', displayName: '새 담당' },
          role: 'Primary',
          startDate: '2026-12-04'
        }
      )
    ).rejects.toThrow('담당 이력을 추가하지 못했습니다');
    expect(mergeCount).toBe(2);
    const merges = client.requests.filter((r: IRecordedRequest) => r.method === 'POST' && r.url.indexOf('/items(10)') >= 0);
    const rollbackBody = JSON.parse(merges[1].body || '{}');
    expect(rollbackBody.EndDate).toBeNull();
  });

  it('searches people through the SharePoint people picker endpoint', async () => {
    const { repo, client } = repository((): IFakeResult => ({
      body: {
        d: {
          ClientPeoplePickerSearchUser: JSON.stringify([
            {
              Key: 'i:0#.f|membership|kim@contoso.com',
              DisplayText: '김민준',
              Description: 'kim@contoso.com',
              EntityType: 'User',
              EntityData: { Email: 'kim@contoso.com', Title: '김민준' }
            }
          ])
        }
      }
    }));

    const people = await repo.searchPeople('김');
    expect(people).toEqual([
      { id: 'i:0#.f|membership|kim@contoso.com', displayName: '김민준', email: 'kim@contoso.com' }
    ]);
    expect(client.requests[0].url).toContain('clientPeoplePickerSearchUser');
  });
});
