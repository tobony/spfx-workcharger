import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Version } from '@microsoft/sp-core-library';
import {
  type IPropertyPaneConfiguration,
  PropertyPaneDropdown,
  PropertyPaneTextField
} from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';
import type { IReadonlyTheme } from '@microsoft/sp-component-base';
import { SPPermission } from '@microsoft/sp-page-context';
import type { PartialTheme } from '@fluentui/react';

import * as strings from 'WorkChargerWebPartStrings';
import WorkCharger from './components/WorkCharger';
import type { IWorkChargerProps } from './components/IWorkChargerProps';
import type { ViewTab, ZoomLevel } from './models/IAssignment';
import type { IAssignmentRepository } from './services/IAssignmentRepository';
import {
  DEFAULT_ASSIGNMENTS_LIST_TITLE,
  DEFAULT_PROJECTS_LIST_TITLE,
  SharePointAssignmentRepository
} from './services/SharePointAssignmentRepository';

export interface IWorkChargerWebPartProps {
  title: string;
  defaultTab: ViewTab;
  defaultZoom: ZoomLevel;
  siteUrl: string;
  projectsListTitle: string;
  assignmentsListTitle: string;
}

export default class WorkChargerWebPart extends BaseClientSideWebPart<IWorkChargerWebPartProps> {
  private _isDarkTheme: boolean = false;
  private _theme: IReadonlyTheme | undefined;
  private _root: Root | undefined;
  private _repository: IAssignmentRepository | undefined;
  private _repositoryKey: string = '';

  public render(): void {
    const element: React.ReactElement<IWorkChargerProps> = React.createElement(WorkCharger, {
      repository: this._repositoryForRender(),
      title: this.properties.title || strings.DefaultTitle,
      defaultTab: this.properties.defaultTab || 'project',
      defaultZoom: this.properties.defaultZoom || 'year',
      isDarkTheme: this._isDarkTheme,
      // SPFx 테마와 Fluent v8 테마는 구조가 같다 (섹션 배경 변형 포함).
      theme: this._theme as PartialTheme | undefined,
      isSampleData: false,
      canEdit: this._canEdit()
    });

    if (!this._root) {
      this._root = createRoot(this.domElement);
    }
    this._root.render(element);
  }

  protected onInit(): Promise<void> {
    return super.onInit();
  }

  private _repositoryForRender(): IAssignmentRepository {
    const configuredSiteUrl: string = (this.properties.siteUrl || '').trim().replace(/\/+$/, '');
    const webUrl: string = configuredSiteUrl || this.context.pageContext.web.absoluteUrl.replace(/\/+$/, '');
    const projectsListTitle: string = this.properties.projectsListTitle || DEFAULT_PROJECTS_LIST_TITLE;
    const assignmentsListTitle: string = this.properties.assignmentsListTitle || DEFAULT_ASSIGNMENTS_LIST_TITLE;
    const key: string = `${webUrl}|${projectsListTitle}|${assignmentsListTitle}`;
    if (!this._repository || this._repositoryKey !== key) {
      this._repository = new SharePointAssignmentRepository({
        spHttpClient: this.context.spHttpClient,
        webUrl,
        projectsListTitle,
        assignmentsListTitle
      });
      this._repositoryKey = key;
    }
    return this._repository;
  }

  /** 웹에 항목 추가·수정·삭제 권한이 있을 때만 편집 UI 를 보여준다. */
  private _canEdit(): boolean {
    const permissions = this.context.pageContext.web.permissions;
    return (
      permissions.hasPermission(SPPermission.manageLists) ||
      (permissions.hasPermission(SPPermission.addListItems) &&
        permissions.hasPermission(SPPermission.editListItems) &&
        permissions.hasPermission(SPPermission.deleteListItems))
    );
  }

  protected onThemeChanged(currentTheme: IReadonlyTheme | undefined): void {
    if (!currentTheme) {
      return;
    }
    this._theme = currentTheme;
    this._isDarkTheme = !!currentTheme.isInverted;
  }

  protected onDispose(): void {
    this._root?.unmount();
    this._root = undefined;
  }

  protected get dataVersion(): Version {
    return Version.parse('1.0');
  }

  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [
        {
          header: { description: strings.PropertyPaneDescription },
          groups: [
            {
              groupName: strings.BasicGroupName,
              groupFields: [
                PropertyPaneTextField('title', { label: strings.TitleFieldLabel }),
                PropertyPaneDropdown('defaultTab', {
                  label: strings.DefaultTabFieldLabel,
                  options: [
                    { key: 'project', text: strings.TabProject },
                    { key: 'assignee', text: strings.TabAssignee },
                    { key: 'handover', text: strings.TabHandover }
                  ]
                }),
                PropertyPaneDropdown('defaultZoom', {
                  label: strings.DefaultZoomFieldLabel,
                  options: [
                    { key: 'year', text: strings.ZoomYear },
                    { key: 'quarter', text: strings.ZoomQuarter },
                    { key: 'month', text: strings.ZoomMonth }
                  ]
                })
              ]
            },
            {
              groupName: strings.DataGroupName,
              groupFields: [
                PropertyPaneTextField('siteUrl', {
                  label: strings.SiteUrlFieldLabel,
                  description: strings.SiteUrlFieldDescription
                }),
                PropertyPaneTextField('projectsListTitle', { label: strings.ProjectsListTitleFieldLabel }),
                PropertyPaneTextField('assignmentsListTitle', { label: strings.AssignmentsListTitleFieldLabel })
              ]
            }
          ]
        }
      ]
    };
  }
}
