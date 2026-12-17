declare interface IWorkChargerWebPartStrings {
  PropertyPaneDescription: string;
  BasicGroupName: string;
  DataGroupName: string;
  DefaultTitle: string;
  TitleFieldLabel: string;
  SiteUrlFieldLabel: string;
  SiteUrlFieldDescription: string;
  ProjectsListTitleFieldLabel: string;
  AssignmentsListTitleFieldLabel: string;
  DefaultTabFieldLabel: string;
  DefaultZoomFieldLabel: string;
  TabProject: string;
  TabAssignee: string;
  TabHandover: string;
  ZoomYear: string;
  ZoomQuarter: string;
  ZoomMonth: string;
}

declare module 'WorkChargerWebPartStrings' {
  const strings: IWorkChargerWebPartStrings;
  export = strings;
}
