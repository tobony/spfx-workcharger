#!/usr/bin/env node
/**
 * WorkCharger SharePoint 목록을 프로비저닝합니다.
 *
 * 사용:
 *   node scripts/provision-lists.mjs --site https://contoso.sharepoint.com/sites/team
 *   node scripts/provision-lists.mjs --site ... --dry-run
 *
 * 요구: m365 CLI 로그인 (`m365 login`), 대상 사이트의 목록 생성/열 추가 권한.
 * 멱등: 이미 있는 목록·필드는 건드리지 않고, 마지막에 다시 읽어 검증합니다.
 */
import { execFileSync } from 'node:child_process';
import process from 'node:process';

const PROJECTS_FIELDS = [
  {
    internalName: 'Code',
    xml: (listId) =>
      `<Field Type="Text" Name="Code" DisplayName="프로젝트 코드" Required="FALSE" MaxLength="64" ID="{5d08555b-c98a-4857-aaf7-c414453445b9}" SourceID="{${listId}}" StaticName="Code" />`
  },
  {
    internalName: 'Status',
    xml: (listId) =>
      `<Field Type="Text" Name="Status" DisplayName="상태" Required="FALSE" MaxLength="64" ID="{aa8e7777-a1b5-4af3-a9d3-63c590ecb431}" SourceID="{${listId}}" StaticName="Status" />`
  }
];

const ASSIGNMENT_FIELDS = [
  {
    internalName: 'Project',
    xml: (listId, projectsListId) =>
      `<Field Type="Lookup" Name="Project" DisplayName="프로젝트" List="{${projectsListId}}" ShowField="Title" Required="TRUE" ID="{da1b034a-f28f-4bb2-8214-a5c960d57ce9}" SourceID="{${listId}}" StaticName="Project" />`
  },
  {
    internalName: 'Assignee',
    xml: (listId) =>
      `<Field Type="User" Name="Assignee" DisplayName="담당자" Required="TRUE" ID="{c92f5ba2-9c1d-4179-b257-fc470e83e42e}" SourceID="{${listId}}" StaticName="Assignee" />`
  },
  {
    internalName: 'Role',
    xml: (listId) =>
      `<Field Type="Choice" Name="Role" DisplayName="역할" Format="Dropdown" FillInChoice="FALSE" Required="TRUE" ID="{7e7b953b-ffb8-4509-a75d-a6ce6f7b5a5d}" SourceID="{${listId}}" StaticName="Role"><CHOICES><CHOICE>Primary</CHOICE><CHOICE>Secondary</CHOICE></CHOICES><Default>Primary</Default></Field>`
  },
  {
    internalName: 'StartDate',
    xml: (listId) =>
      `<Field Type="DateTime" Name="StartDate" DisplayName="시작일" Format="DateOnly" FriendlyDisplayFormat="Disabled" Required="TRUE" ID="{87031ee4-867a-4eb6-a006-fad0b9b766d3}" SourceID="{${listId}}" StaticName="StartDate" />`
  },
  {
    internalName: 'EndDate',
    xml: (listId) =>
      `<Field Type="DateTime" Name="EndDate" DisplayName="종료일" Format="DateOnly" FriendlyDisplayFormat="Disabled" Required="FALSE" ID="{26b39835-3586-4f1a-b0d4-da7ef7ff9d34}" SourceID="{${listId}}" StaticName="EndDate" />`
  },
  {
    internalName: 'HandoverNote',
    xml: (listId) =>
      `<Field Type="Note" Name="HandoverNote" DisplayName="인수인계 메모" NumLines="4" RichText="FALSE" Required="FALSE" ID="{faf3d6b8-4086-439d-b209-d48237454ec9}" SourceID="{${listId}}" StaticName="HandoverNote" />`
  }
];

function parseArgs(argv) {
  const result = {
    site: process.env.WORKCHARGER_SITE || '',
    projectsList: 'WorkChargerProjects',
    assignmentsList: 'WorkChargerAssignments',
    dryRun: false
  };
  for (let i = 0; i < argv.length; i++) {
    const value = argv[i];
    if (value === '--site') {
      result.site = argv[++i] || '';
    } else if (value === '--projects-list') {
      result.projectsList = argv[++i] || '';
    } else if (value === '--assignments-list') {
      result.assignmentsList = argv[++i] || '';
    } else if (value === '--dry-run') {
      result.dryRun = true;
    } else if (value === '--help' || value === '-h') {
      printHelp();
      process.exit(0);
    } else {
      console.error(`알 수 없는 인자: ${value}`);
      printHelp();
      process.exit(1);
    }
  }
  return result;
}

function printHelp() {
  console.log(`Usage: node scripts/provision-lists.mjs --site <sharepoint-site-url> [options]

Options:
  --site <url>                목록을 만들 SharePoint 사이트 URL (또는 WORKCHARGER_SITE)
  --projects-list <title>     프로젝트 목록 이름 (기본 WorkChargerProjects)
  --assignments-list <title>  담당 이력 목록 이름 (기본 WorkChargerAssignments)
  --dry-run                   변경하지 않고 할 작업만 출력
  --help                      이 도움말`);
}

function m365(args) {
  try {
    const stdout = execFileSync('m365', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    return stdout;
  } catch (error) {
    const stderr = error && error.stderr ? String(error.stderr) : '';
    const stdout = error && error.stdout ? String(error.stdout) : '';
    throw new Error(`m365 ${args.join(' ')} 실패: ${stderr || stdout || error.message}`);
  }
}

function m365Json(args) {
  const output = m365([...args, '--output', 'json']);
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(`m365 JSON 출력을 해석하지 못했습니다: ${output.slice(0, 400)}`);
  }
}

function getLists(site) {
  const lists = m365Json(['spo', 'list', 'list', '--webUrl', site]);
  if (!Array.isArray(lists)) {
    throw new Error(`목록을 읽지 못했습니다: ${JSON.stringify(lists).slice(0, 400)}`);
  }
  return lists;
}

function ensureList(site, title, description, dryRun) {
  const existing = getLists(site).filter((list) => list.Title === title)[0];
  if (existing) {
    console.log(`  - 목록 '${title}' 이미 있음 (${existing.Id})`);
    return existing;
  }
  if (dryRun) {
    console.log(`  - 목록 '${title}' 생성 예정`);
    return undefined;
  }
  console.log(`  + 목록 '${title}' 생성`);
  m365([
    'spo',
    'list',
    'add',
    '--webUrl',
    site,
    '--title',
    title,
    '--baseTemplate',
    'GenericList',
    '--description',
    description,
    '--listExperienceOptions',
    'NewExperience',
    '--enableAttachments',
    'false'
  ]);
  const created = getLists(site).filter((list) => list.Title === title)[0];
  if (!created) {
    throw new Error(`목록 '${title}'을 만들었지만 다시 조회되지 않습니다.`);
  }
  return created;
}

function getFields(site, listTitle) {
  const fields = m365Json(['spo', 'field', 'list', '--webUrl', site, '--listTitle', listTitle]);
  if (!Array.isArray(fields)) {
    throw new Error(`필드를 읽지 못했습니다: ${JSON.stringify(fields).slice(0, 400)}`);
  }
  return fields;
}

function ensureFields(site, listTitle, listId, definitions, dryRun, projectsListId, listExists) {
  const existing = listExists ? getFields(site, listTitle) : [];
  const names = existing.map((field) => field.InternalName || field.Name);
  definitions.forEach((definition) => {
    if (names.indexOf(definition.internalName) >= 0) {
      console.log(`  - 필드 '${definition.internalName}' 이미 있음`);
      return;
    }
    if (dryRun) {
      console.log(`  - 필드 '${definition.internalName}' 추가 예정`);
      return;
    }
    console.log(`  + 필드 '${definition.internalName}' 추가`);
    const xml = definition.xml(listId, projectsListId);
    m365([
      'spo',
      'field',
      'add',
      '--webUrl',
      site,
      '--listTitle',
      listTitle,
      '--xml',
      xml,
      '--options',
      'AddFieldInternalNameHint,AddFieldToDefaultView'
    ]);
  });
}

function verify(site, projectsList, assignmentsList, dryRun) {
  if (dryRun) {
    console.log('\n[dry-run] 검증 생략');
    return;
  }
  const lists = getLists(site);
  const missingLists = [projectsList, assignmentsList].filter(
    (title) => !lists.some((list) => list.Title === title)
  );
  if (missingLists.length > 0) {
    throw new Error(`검증 실패: 목록 없음 - ${missingLists.join(', ')}`);
  }
  const projectNames = getFields(site, projectsList).map((f) => f.InternalName || f.Name);
  const assignmentNames = getFields(site, assignmentsList).map((f) => f.InternalName || f.Name);
  const expectedProjects = PROJECTS_FIELDS.map((f) => f.internalName);
  const expectedAssignments = ['Project', 'Assignee', 'Role', 'StartDate', 'EndDate', 'HandoverNote'];
  const missingProjectFields = expectedProjects.filter((name) => projectNames.indexOf(name) < 0);
  const missingAssignmentFields = expectedAssignments.filter((name) => assignmentNames.indexOf(name) < 0);
  if (missingProjectFields.length > 0 || missingAssignmentFields.length > 0) {
    throw new Error(
      `검증 실패: 프로젝트 필드 [${missingProjectFields.join(', ')}], 담당 이력 필드 [${missingAssignmentFields.join(', ')}]`
    );
  }
  console.log('\n검증 완료: 목록 2개와 필드가 모두 있습니다.');
  console.log(`  - ${projectsList}: ${projectNames.filter((n) => n && n !== 'Id' && n !== 'Title' && !n.startsWith('_')).join(', ')}`);
  console.log(`  - ${assignmentsList}: ${assignmentNames.filter((n) => n && n !== 'Id' && n !== 'Title' && !n.startsWith('_')).join(', ')}`);
}

const args = parseArgs(process.argv.slice(2));
if (!args.site) {
  console.error('--site 가 필요합니다. 예: node scripts/provision-lists.mjs --site https://contoso.sharepoint.com/sites/team');
  process.exit(1);
}
const site = args.site.replace(/\/+$/, '');

console.log(`대상 사이트: ${site}`);
console.log(`프로젝트 목록: ${args.projectsList}`);
console.log(`담당 이력 목록: ${args.assignmentsList}`);
if (args.dryRun) {
  console.log('모드: dry-run (변경 없음)');
}
console.log('');

const projects = ensureList(
  site,
  args.projectsList,
  'WorkCharger 프로젝트 목록 (Title, Code, Status)',
  args.dryRun
);
const projectsId = projects ? projects.Id : '{project-list-id}';
console.log(`  필드 확인: ${args.projectsList}`);
ensureFields(site, args.projectsList, projectsId, PROJECTS_FIELDS, args.dryRun, undefined, !!projects);

const assignments = ensureList(
  site,
  args.assignmentsList,
  'WorkCharger 담당 이력 목록 (Project, Assignee, Role, StartDate, EndDate, HandoverNote)',
  args.dryRun
);
const assignmentsId = assignments ? assignments.Id : '{assignment-list-id}';
console.log(`  필드 확인: ${args.assignmentsList}`);
ensureFields(site, args.assignmentsList, assignmentsId, ASSIGNMENT_FIELDS, args.dryRun, projectsId, !!assignments);

verify(site, args.projectsList, args.assignmentsList, args.dryRun);
