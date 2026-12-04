import type { IAssignment, IPerson, IProject } from '../models/IAssignment';
import type { IAssignmentRepository, NewAssignment } from './IAssignmentRepository';
import { sampleAssignments, samplePeople, sampleProjects } from './sampleData';

function cloneAssignment(a: IAssignment): IAssignment {
  return { ...a, assignee: { ...a.assignee } };
}

/** 메모리 저장소. 웹파트를 새로 고치면 초기 데이터로 돌아간다. */
export class MockAssignmentRepository implements IAssignmentRepository {
  private _projects: IProject[];
  private _assignments: IAssignment[];

  public constructor(projects: IProject[] = sampleProjects, assignments: IAssignment[] = sampleAssignments) {
    this._projects = projects.map((p) => ({ ...p }));
    this._assignments = assignments.map(cloneAssignment);
  }

  public getProjects(): Promise<IProject[]> {
    return Promise.resolve(this._projects.map((p) => ({ ...p })));
  }

  public getAssignments(): Promise<IAssignment[]> {
    return Promise.resolve(this._assignments.map(cloneAssignment));
  }

  public addAssignment(item: NewAssignment): Promise<IAssignment> {
    const id = this._assignments.reduce((max, a) => Math.max(max, a.id), 0) + 1;
    const created: IAssignment = { ...item, id, assignee: { ...item.assignee } };
    this._assignments.push(created);
    return Promise.resolve(cloneAssignment(created));
  }

  public updateAssignment(item: IAssignment): Promise<IAssignment> {
    return this._attempt(() => {
      this._assignments[this._indexOf(item.id)] = cloneAssignment(item);
      return cloneAssignment(item);
    });
  }

  public deleteAssignment(id: number): Promise<void> {
    return this._attempt(() => {
      this._assignments.splice(this._indexOf(id), 1);
    });
  }

  public applyHandover(updated: IAssignment, created: NewAssignment): Promise<IAssignment> {
    // 존재 확인을 먼저 해서 한쪽만 반영되는 일이 없게 한다.
    return this._attempt(() => this._indexOf(updated.id)).then((index) => {
      this._assignments[index] = cloneAssignment(updated);
      return this.addAssignment(created);
    });
  }

  /** 동기 예외도 거부된 Promise로 돌려준다 (호출부의 catch가 항상 동작하도록). */
  private _attempt<T>(fn: () => T): Promise<T> {
    try {
      return Promise.resolve(fn());
    } catch (e) {
      return Promise.reject(e);
    }
  }

  public searchPeople(query: string): Promise<IPerson[]> {
    const q = query.trim().toLowerCase();
    if (!q) {
      return Promise.resolve([]);
    }
    return Promise.resolve(
      samplePeople
        .filter((p) => p.displayName.toLowerCase().indexOf(q) >= 0 || (p.email || '').toLowerCase().indexOf(q) >= 0)
        .map((p) => ({ ...p }))
    );
  }

  private _indexOf(id: number): number {
    for (let i = 0; i < this._assignments.length; i++) {
      if (this._assignments[i].id === id) {
        return i;
      }
    }
    throw new Error(`Assignment ${id} not found`);
  }
}
