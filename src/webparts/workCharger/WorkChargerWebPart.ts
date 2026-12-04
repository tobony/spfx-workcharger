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
import type { PartialTheme } from '@fluentui/react';

import * as strings from 'WorkChargerWebPartStrings';
import WorkCharger from './components/WorkCharger';
import type { IWorkChargerProps } from './components/IWorkChargerProps';
import type { ViewTab, ZoomLevel } from './models/IAssignment';
import type { IAssignmentRepository } from './services/IAssignmentRepository';
import { MockAssignmentRepository } from './services/MockAssignmentRepository';

export interface IWorkChargerWebPartProps {
  title: string;
  defaultTab: ViewTab;
  defaultZoom: ZoomLevel;
}

export default class WorkChargerWebPart extends BaseClientSideWebPart<IWorkChargerWebPartProps> {
  private _isDarkTheme: boolean = false;
  private _theme: IReadonlyTheme | undefined;
  private _root: Root | undefined;
  private _repository: IAssignmentRepository | undefined;

  public render(): void {
    const element: React.ReactElement<IWorkChargerProps> = React.createElement(WorkCharger, {
      repository: this._repository as IAssignmentRepository,
      title: this.properties.title || strings.DefaultTitle,
      defaultTab: this.properties.defaultTab || 'project',
      defaultZoom: this.properties.defaultZoom || 'year',
      isDarkTheme: this._isDarkTheme,
      // SPFx 테마와 Fluent v8 테마는 구조가 같다 (섹션 배경 변형 포함).
      theme: this._theme as PartialTheme | undefined,
      isSampleData: true,
      // 3단계: 샘플 저장소는 항상 편집 허용. 4단계에서 리스트 편집 권한으로 판단한다.
      canEdit: true
    });

    if (!this._root) {
      this._root = createRoot(this.domElement);
    }
    this._root.render(element);
  }

  protected onInit(): Promise<void> {
    // 2단계: 샘플 데이터. 4단계에서 SharePoint List 저장소로 교체한다.
    this._repository = new MockAssignmentRepository();
    return super.onInit();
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
            }
          ]
        }
      ]
    };
  }
}
