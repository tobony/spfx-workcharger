import {
  SPHttpClient,
  type SPHttpClientResponse
} from '@microsoft/sp-http';
import type { IAssignment, IPerson, IProject } from '../models/IAssignment';
import type { IAssignmentRepository, NewAssignment } from './IAssignmentRepository';

export const DEFAULT_PROJECTS_LIST_TITLE: string = 'WorkChargerProjects';
export const DEFAULT_ASSIGNMENTS_LIST_TITLE: string = 'WorkChargerAssignments';

export interface ISharePointAssignmentRepositoryOptions {
  spHttpClient: SPHttpClient;
  /** 목록이 있는 SharePoint 웹 URL (예: https://contoso.sharepoint.com/sites/team). */
  webUrl: string;
  projectsListTitle?: string;
  assignmentsListTitle?: string;
}

interface ISpProjectItem {
  Id: number;
  Title?: string;
  Code?: string;
  Status?: string;
}

interface ISpUserValue {
  Id?: number;
  Title?: string;
  EMail?: string;
  Email?: string;
  LoginName?: string;
  NameId?: string;
}

interface ISpAssignmentItem {
  Id: number;
  Title?: string;
  ProjectId?: number;
  AssigneeId?: number;
  Assignee?: ISpUserValue | string;
  Role?: string;
  StartDate?: string;
  EndDate?: string;
  HandoverNote?: string;
}

interface ISpListResponse<T> {
  value?: T[];
  'odata.nextLink'?: string;
  '@odata.nextLink'?: string;
}

interface IPeoplePickerEntityData {
  Email?: string;
  Title?: string;
  SPUserID?: string;
}

interface IPeoplePickerEntity {
  Key?: string;
  DisplayText?: string;
  Description?: string;
  EntityType?: string;
  EntityData?: IPeoplePickerEntityData;
}

interface ISpUserResult {
  Id?: number;
}

export interface ISiteUserInfo {
  Id: number;
  Title?: string;
  LoginName?: string;
  Email?: string;
}

export interface ISiteUserMap {
  [id: string]: ISiteUserInfo;
}

interface ISpErrorBody {
  'odata.error'?: { message?: { value?: string } };
  error?: { message?: string };
}

const JSON_HEADERS: { [key: string]: string } = {
  Accept: 'application/json;odata=nometadata',
  'Content-Type': 'application/json;odata=nometadata',
  'odata-version': ''
};

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function escapeODataString(value: string): string {
  return value.replace(/'/g, "''");
}

/** ISO 날짜 `YYYY-MM-DD` → SharePoint DateTime 저장값 (UTC 자정). */
export function toSharePointDate(isoDate: string): string {
  return `${isoDate}T00:00:00Z`;
}

/** SharePoint DateTime 응답(ISO 또는 /Date(…)/) → `YYYY-MM-DD`. */
export function toIsoDateOnly(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const text: string = String(value);
  const isoMatch: RegExpExecArray | null = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (isoMatch) {
    return isoMatch[1];
  }
  const dateMatch: RegExpExecArray | null = /\/Date\((-?\d+)/.exec(text);
  const date: Date = dateMatch ? new Date(Number(dateMatch[1])) : new Date(text);
  if (isNaN(date.getTime())) {
    return undefined;
  }
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function mapProjectItem(item: ISpProjectItem): IProject {
  return {
    id: Number(item.Id),
    title: item.Title ? String(item.Title) : '',
    code: item.Code ? String(item.Code) : undefined,
    status: item.Status ? String(item.Status) : undefined
  };
}

export function mapAssignmentItem(item: ISpAssignmentItem, siteUsers?: ISiteUserMap): IAssignment {
  const user: ISpUserValue = item.Assignee && typeof item.Assignee === 'object' ? item.Assignee : {};
  const numericId: string =
    item.AssigneeId !== undefined
      ? String(item.AssigneeId)
      : user.Id !== undefined
        ? String(user.Id)
        : typeof item.Assignee === 'string'
          ? item.Assignee
          : '';
  const siteUser: ISiteUserInfo | undefined = siteUsers ? siteUsers[numericId] : undefined;
  // 사람 필드는 로그인 이름을 id 로 쓴다. 검색 결과의 Key 와 같은 형식이라 비교가 일관된다.
  const id: string = user.LoginName || user.NameId || (siteUser && siteUser.LoginName) || numericId;
  return {
    id: Number(item.Id),
    projectId: Number(item.ProjectId || 0),
    assignee: {
      id,
      displayName: user.Title
        ? String(user.Title)
        : siteUser && siteUser.Title
          ? siteUser.Title
          : typeof item.Assignee === 'string'
            ? item.Assignee
            : '',
      email: user.EMail || user.Email || (siteUser && siteUser.Email) || undefined
    },
    role: item.Role === 'Secondary' ? 'Secondary' : 'Primary',
    startDate: toIsoDateOnly(item.StartDate) || '',
    endDate: toIsoDateOnly(item.EndDate),
    handoverNote: item.HandoverNote ? String(item.HandoverNote) : undefined
  };
}

export function mapPeoplePickerResults(entities: IPeoplePickerEntity[]): IPerson[] {
  const seen: { [id: string]: boolean } = {};
  const people: IPerson[] = [];
  entities.forEach((entity: IPeoplePickerEntity) => {
    const key: string = entity.Key || '';
    if (!key) {
      return;
    }
    if (entity.EntityType && entity.EntityType !== 'User') {
      return;
    }
    if (seen[key]) {
      return;
    }
    seen[key] = true;
    const data: IPeoplePickerEntityData = entity.EntityData || {};
    people.push({
      id: key,
      displayName: entity.DisplayText || data.Title || key,
      email: data.Email || entity.Description || undefined
    });
  });
  return people;
}

/**
 * SharePoint 목록 기반 담당 이력 저장소.
 *
 * - WorkChargerProjects: Title, Code, Status
 * - WorkChargerAssignments: Title, Project(Lookup→WorkChargerProjects), Assignee(User),
 *                           Role(Choice), StartDate/EndDate(DateTime DateOnly), HandoverNote(Note)
 *
 * 저장소의 `Assignee` 값은 목록 항목의 `AssigneeId` 로 쓰고, 사람 식별자는
 * People Picker 검색 결과의 `Key`(로그인 이름)와 같은 형식을 유지한다.
 */
export class SharePointAssignmentRepository implements IAssignmentRepository {
  private readonly _http: SPHttpClient;
  private readonly _webUrl: string;
  private readonly _projectsListTitle: string;
  private readonly _assignmentsListTitle: string;
  private _projects: IProject[] | undefined;
  private _siteUsers: ISiteUserMap | undefined;
  private readonly _userIds: { [loginName: string]: number } = {};

  public constructor(options: ISharePointAssignmentRepositoryOptions) {
    this._http = options.spHttpClient;
    this._webUrl = options.webUrl.replace(/\/+$/, '');
    this._projectsListTitle = options.projectsListTitle || DEFAULT_PROJECTS_LIST_TITLE;
    this._assignmentsListTitle = options.assignmentsListTitle || DEFAULT_ASSIGNMENTS_LIST_TITLE;
  }

  private _listUrl(title: string): string {
    return `${this._webUrl}/_api/web/lists/getbytitle('${escapeODataString(title)}')`;
  }

  private async _describeFailure(res: SPHttpClientResponse, prefix: string): Promise<string> {
    let detail: string = `HTTP ${res.status} ${res.statusText}`;
    try {
      const body: ISpErrorBody = await res.json();
      const message: string =
        (body['odata.error'] && body['odata.error'].message && body['odata.error'].message.value) ||
        (body.error && body.error.message) ||
        '';
      if (message) {
        detail = `${detail}: ${message}`;
      }
    } catch {
      // 응답 본문이 JSON 이 아니면 상태 코드만 남긴다.
    }
    return `${prefix} (${detail})`;
  }

  private async _getPaged<T>(initialUrl: string): Promise<T[]> {
    let url: string = initialUrl;
    const items: T[] = [];
    for (let page: number = 0; page < 100 && url; page++) {
      const res: SPHttpClientResponse = await this._http.get(url, SPHttpClient.configurations.v1, {
        headers: { Accept: 'application/json;odata=nometadata' }
      });
      if (!res.ok) {
        throw new Error(await this._describeFailure(res, `데이터를 읽지 못했습니다`));
      }
      const data: ISpListResponse<T> = (await res.json()) as ISpListResponse<T>;
      if (data && data.value) {
        data.value.forEach((item: T) => items.push(item));
      }
      url = (data && (data['odata.nextLink'] || data['@odata.nextLink'])) || '';
    }
    return items;
  }

  private async _getAllItems<T>(listTitle: string, query: string): Promise<T[]> {
    try {
      return await this._getPaged<T>(`${this._listUrl(listTitle)}/items?${query}`);
    } catch (error) {
      const message: string = error instanceof Error ? error.message : String(error);
      throw new Error(`목록 '${listTitle}'을 읽지 못했습니다 (${message})`);
    }
  }

  private async _getSiteUsers(): Promise<ISiteUserMap> {
    if (this._siteUsers) {
      return this._siteUsers;
    }
    const users: ISiteUserInfo[] = await this._getPaged<ISiteUserInfo>(
      `${this._webUrl}/_api/web/siteusers?$select=Id,Title,LoginName,Email&$top=5000`
    );
    const map: ISiteUserMap = {};
    users.forEach((user: ISiteUserInfo) => {
      map[String(user.Id)] = user;
    });
    this._siteUsers = map;
    return map;
  }

  public async getProjects(): Promise<IProject[]> {
    const items: ISpProjectItem[] = await this._getAllItems<ISpProjectItem>(
      this._projectsListTitle,
      '$select=Id,Title,Code,Status&$orderby=Id asc&$top=5000'
    );
    const projects: IProject[] = items.map(mapProjectItem);
    this._projects = projects;
    return projects.map((p: IProject) => ({ ...p }));
  }

  public async getAssignments(): Promise<IAssignment[]> {
    const results: [ISpAssignmentItem[], ISiteUserMap] = await Promise.all([
      this._getAllItems<ISpAssignmentItem>(
        this._assignmentsListTitle,
        '$select=Id,ProjectId,AssigneeId,Role,StartDate,EndDate,HandoverNote,Assignee/Title,Assignee/EMail&$expand=Assignee&$orderby=Id asc&$top=5000'
      ),
      this._getSiteUsers()
    ]);
    return results[0].map((item: ISpAssignmentItem) => mapAssignmentItem(item, results[1]));
  }

  private async _resolveUserId(person: IPerson): Promise<number> {
    const cached: number | undefined = this._userIds[person.id];
    if (cached !== undefined) {
      return cached;
    }
    if (/^\d+$/.test(person.id)) {
      const numeric: number = Number(person.id);
      this._userIds[person.id] = numeric;
      return numeric;
    }
    const res: SPHttpClientResponse = await this._http.post(
      `${this._webUrl}/_api/web/ensureuser`,
      SPHttpClient.configurations.v1,
      {
        headers: JSON_HEADERS,
        body: JSON.stringify({ logonName: person.id })
      }
    );
    if (!res.ok) {
      throw new Error(await this._describeFailure(res, `담당자 '${person.displayName}' 계정을 확인하지 못했습니다`));
    }
    const user: ISpUserResult = (await res.json()) as ISpUserResult;
    if (!user || typeof user.Id !== 'number') {
      throw new Error(`담당자 '${person.displayName}'의 SharePoint 사용자 ID를 얻지 못했습니다.`);
    }
    this._userIds[person.id] = user.Id;
    return user.Id;
  }

  private async _getProjectTitle(projectId: number): Promise<string> {
    if (!this._projects) {
      await this.getProjects();
    }
    const project: IProject | undefined = (this._projects || []).filter((p: IProject) => p.id === projectId)[0];
    if (!project) {
      throw new Error(`프로젝트 #${projectId}를 찾을 수 없습니다.`);
    }
    return project.title;
  }

  private _buildItemBody(item: NewAssignment | IAssignment, userId: number, projectTitle: string): { [key: string]: unknown } {
    return {
      // SharePoint 목록의 기본 필수 필드. 사람이 목록에서도 구분할 수 있게 요약한다.
      Title: `${projectTitle} - ${item.assignee.displayName}`,
      ProjectId: item.projectId,
      AssigneeId: userId,
      Role: item.role,
      StartDate: toSharePointDate(item.startDate),
      EndDate: item.endDate ? toSharePointDate(item.endDate) : null,
      HandoverNote: item.handoverNote || ''
    };
  }

  public async addAssignment(item: NewAssignment): Promise<IAssignment> {
    const values: [number, string] = await Promise.all([
      this._resolveUserId(item.assignee),
      this._getProjectTitle(item.projectId)
    ]);
    const body: { [key: string]: unknown } = this._buildItemBody(item, values[0], values[1]);
    const res: SPHttpClientResponse = await this._http.post(
      `${this._listUrl(this._assignmentsListTitle)}/items`,
      SPHttpClient.configurations.v1,
      { headers: JSON_HEADERS, body: JSON.stringify(body) }
    );
    if (!res.ok) {
      throw new Error(await this._describeFailure(res, '담당 이력을 추가하지 못했습니다'));
    }
    const created: ISpAssignmentItem = (await res.json()) as ISpAssignmentItem;
    return mapAssignmentItem(created);
  }

  public async updateAssignment(item: IAssignment): Promise<IAssignment> {
    const values: [number, string] = await Promise.all([
      this._resolveUserId(item.assignee),
      this._getProjectTitle(item.projectId)
    ]);
    const body: { [key: string]: unknown } = this._buildItemBody(item, values[0], values[1]);
    const res: SPHttpClientResponse = await this._http.post(
      `${this._listUrl(this._assignmentsListTitle)}/items(${item.id})`,
      SPHttpClient.configurations.v1,
      {
        headers: { ...JSON_HEADERS, 'IF-MATCH': '*', 'X-HTTP-Method': 'MERGE' },
        body: JSON.stringify(body)
      }
    );
    if (!res.ok) {
      throw new Error(await this._describeFailure(res, '담당 이력을 수정하지 못했습니다'));
    }
    return { ...item, assignee: { ...item.assignee } };
  }

  public async deleteAssignment(id: number): Promise<void> {
    const res: SPHttpClientResponse = await this._http.post(
      `${this._listUrl(this._assignmentsListTitle)}/items(${id})`,
      SPHttpClient.configurations.v1,
      {
        headers: { ...JSON_HEADERS, 'IF-MATCH': '*', 'X-HTTP-Method': 'DELETE' }
      }
    );
    if (!res.ok) {
      throw new Error(await this._describeFailure(res, '담당 이력을 삭제하지 못했습니다'));
    }
  }

  /**
   * 담당자 변경: 기존 이력 종료(MERGE) 후 새 이력 등록(POST).
   * 새 이력 등록이 실패하면 기존 이력의 종료일을 비워 되돌린다.
   * (SPFx 1.24.2 공개 타입에는 SPHttpClientBatch 가 없어 순차 요청 + 보상으로 처리한다.)
   */
  public async applyHandover(updated: IAssignment, created: NewAssignment): Promise<IAssignment> {
    await this.updateAssignment(updated);
    try {
      return await this.addAssignment(created);
    } catch (createError) {
      try {
        // 기존 이력은 인수인계 전에 종료일이 없었으므로, 엔드일만 다시 비우면 원상복구된다.
        await this.updateAssignment({ ...updated, endDate: undefined });
      } catch (rollbackError) {
        const createMessage: string = createError instanceof Error ? createError.message : String(createError);
        const rollbackMessage: string = rollbackError instanceof Error ? rollbackError.message : String(rollbackError);
        throw new Error(`${createMessage} / 기존 이력 되돌림도 실패했습니다: ${rollbackMessage}`);
      }
      throw createError;
    }
  }

  public async searchPeople(query: string): Promise<IPerson[]> {
    const q: string = query.trim();
    if (!q) {
      return [];
    }
    const res: SPHttpClientResponse = await this._http.post(
      `${this._webUrl}/_api/SP.UI.ApplicationPages.ClientPeoplePickerWebServiceInterface.clientPeoplePickerSearchUser`,
      SPHttpClient.configurations.v1,
      {
        headers: {
          Accept: 'application/json;odata=verbose',
          'Content-Type': 'application/json;odata=verbose',
          'odata-version': ''
        },
        body: JSON.stringify({
          queryParams: {
            __metadata: { type: 'SP.UI.ApplicationPages.ClientPeoplePickerQueryParameters' },
            AllowEmailAddresses: true,
            AllowMultipleEntities: false,
            AllUrlZones: false,
            MaximumEntitySuggestions: 20,
            PrincipalSource: 15,
            PrincipalType: 1,
            QueryString: q
          }
        }),
        webUrl: this._webUrl
      }
    );
    if (!res.ok) {
      throw new Error(await this._describeFailure(res, '사용자를 검색하지 못했습니다'));
    }
    const data: { ClientPeoplePickerSearchUser?: string; d?: { ClientPeoplePickerSearchUser?: string } } =
      (await res.json()) as { ClientPeoplePickerSearchUser?: string; d?: { ClientPeoplePickerSearchUser?: string } };
    const raw: string =
      data.ClientPeoplePickerSearchUser || (data.d && data.d.ClientPeoplePickerSearchUser) || '[]';
    let entities: IPeoplePickerEntity[] = [];
    try {
      entities = JSON.parse(raw) as IPeoplePickerEntity[];
    } catch {
      entities = [];
    }
    return mapPeoplePickerResults(entities);
  }
}
